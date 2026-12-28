import { fetch } from 'undici';
import Batch from '@aws-sdk/client-batch';

const batch = new Batch.BatchClient({ region: process.env.AWS_DEFAULT_REGION });

const jobDefinition = process.env.JOB_DEFINITION;
const t3_queue = process.env.T3_QUEUE as string;
const t3_priority_queue = process.env.T3_PRIORITY_QUEUE as string;
const mega_queue = process.env.MEGA_QUEUE;
const large_queue = process.env.LARGE_QUEUE;

export interface BatchEvent {
    type: string;
    job?: number;
    id?: number;
    source?: string;
    layer?: string;
    name?: string;
    format?: string | null;
    timeout?: number;
}

/**
 * Look up a source's conform.size tag (see CONTRIBUTING.md in the sources
 * repo) to decide whether a job needs the large-disk queue. Fails open to
 * 'standard' - a source we can't check should behave like every source did
 * before this existed, not block submission.
 */
async function sourceSizeTier(event: BatchEvent): Promise<'standard' | 'large'> {
    try {
        const res = await fetch(String(event.source));
        if (!res.ok) return 'standard';

        const src = await res.json() as { layers?: Record<string, Array<{ name: string; conform?: { size?: string } }>> };
        const entries = (src.layers && event.layer && src.layers[event.layer]) || [];
        const entry = entries.find(e => e.name === event.name);

        return entry?.conform?.size === 'large' ? 'large' : 'standard';
    } catch (err) {
        console.error('not ok - failed to check source size tier, defaulting to standard:', err instanceof Error ? err.message : String(err));
        return 'standard';
    }
}

const FABRIC_LAYERS = ['addresses', 'buildings', 'parcels', 'centerlines'];

async function submit(params: Batch.SubmitJobCommandInput): Promise<Batch.SubmitJobCommandOutput> {
    const res = await batch.send(new Batch.SubmitJobCommand(params));
    console.log(`Job ${res.jobName} launched with id ${res.jobId}`);
    return res;
}

/**
 * Submit a Job to AWS Batch
 */
export async function trigger(event: BatchEvent): Promise<void> {
    let timeout = 60 * 60 * 6; // 6 Hours
    if (event.timeout && !isNaN(Number(event.timeout))) timeout = Number(event.timeout);

    if (typeof event !== 'object' || Array.isArray(event)) {
        throw new Error('event must be Key/Value pairs');
    }

    if (!event.type) throw new Error('Event Type Required');
    let params: Batch.SubmitJobCommandInput;

    if (event.type === 'job' || event.type === 'job-ci') {
        if (!event.job) throw new Error('Job ID required');
        if (!event.source) throw new Error('URL of source required');
        if (!event.layer) throw new Error('Layer of source required');
        if (!event.name) throw new Error('Name of source layer required');

        // A source tagged conform.size:"large" (e.g. NAD) always goes to the
        // large-disk queue, regardless of job vs job-ci - correctness over
        // the job-ci fast lane for this rare case.
        const tier = await sourceSizeTier(event);
        const queue = tier === 'large' ? large_queue : (event.type === 'job' ? t3_queue : t3_priority_queue);

        params = {
            jobDefinition: jobDefinition,
            jobQueue: queue,
            jobName: `OA_Job_${event.job}`,
            containerOverrides: {
                command: ['node', 'task.js'],
                environment: [
                    { name: 'OA_JOB_ID', value: String(event.job) },
                ],
                // The job definition's default 1900MB container memory cap is a
                // hard Docker/ECS limit - a huge single-layer source (a
                // multi-GB statewide GDB, a multi-million-row paginated
                // FeatureServer) can exceed it mid-conversion and get silently
                // OOM-killed with no exception surfaced to task.js. Give
                // conform.size:"large" sources more headroom, sized to fit
                // within the large queue's m5.large instances (8GB RAM) -
                // Batch will schedule these only on instance types that can
                // satisfy the request.
                ...(tier === 'large' ? { memory: 7000 } : {}),
            },
            timeout: {
                attemptDurationSeconds: timeout,
            },
        };
    } else if (event.type === 'export') {
        if (!event.id) throw new Error('Export ID required');

        params = {
            jobDefinition: jobDefinition,
            jobQueue: t3_priority_queue,
            jobName: `OA_Export_${event.id}`,
            containerOverrides: {
                command: ['node', 'export.js'],
                environment: [
                    { name: 'OA_EXPORT_ID', value: String(event.id) },
                ],
            },
            timeout: {
                attemptDurationSeconds: timeout,
            },
        };
    } else if (event.type === 'collect') {
        params = {
            jobDefinition: jobDefinition,
            jobQueue: mega_queue,
            jobName: 'OA_Collect',
            containerOverrides: {
                // Container gets 15000MB; Node's default old-space cap (~4GB)
                // would leave most of that unused and force collect.js's
                // MAX_PROCESSED_FEATURES safety valve to skip most real
                // collections. 10000MB raises the heap ceiling while leaving
                // ~5000MB headroom for the OS, container runtime overhead,
                // non-heap V8 memory (array buffers, external allocations),
                // and the process's own baseline footprint.
                command: ['node', '--max-old-space-size=10000', 'collect.js'],
                environment: [],
                vcpus: 4,
                memory: 15000,
            },
            timeout: {
                // The global collection alone takes more than 24 hours: in the
                // 2026-10-18 run the fetch took ~1h, zipping ~8h, the S3/R2
                // upload ~30min, and the processed build was still going after
                // another ~14h when the old 24 hour cap killed the job, before
                // the five regional collections ran at all. Per-source fetches
                // self-timeout well before this, so it is only a backstop.
                attemptDurationSeconds: 60 * 60 * 24 * 3, // 3 days, matching the fabric jobs
            },
            // Mega compute environment is on-demand (task.template.js), so this
            // should be rare - kept as a safety net for the odd AWS-initiated
            // host retirement. Auto-retry only that case; any other failure
            // (real bug, non-zero exit, OOM) still fails immediately.
            retryStrategy: {
                attempts: 2,
                evaluateOnExit: [
                    { action: 'RETRY', onStatusReason: 'Host EC2*' },
                    { action: 'EXIT', onReason: '*' },
                ],
            },
        };
    } else if (event.type === 'fabric') {
        // Each layer (plus borders) is submitted as its own job with its own
        // 3-day budget, so a slow/stuck layer (e.g. addresses, by far the
        // largest) can't starve the others out of the week entirely - they
        // used to all share one job and one timeout, processed sequentially.
        const fabricJobs = [
            { name: 'Border', args: ['--border'] },
            ...FABRIC_LAYERS.map(layer => ({
                name: layer.charAt(0).toUpperCase() + layer.slice(1),
                args: ['--fabric', '--layer', layer],
            })),
        ];

        for (const job of fabricJobs) {
            // addresses and parcels are by far the largest layers. 58GB was
            // not enough for parcels: its tile-join was OOM-killed on
            // tippecanoe 2.31.0 (2026-10-13), and on 2.79.0 tippecanoe itself
            // died with std::bad_alloc while tiling its 16 shards at once
            // (2026-10-18). Give both a bigger box; the other layers/border
            // fit comfortably within the default r6a.2xlarge-sized job.
            const big = job.name === 'Addresses' || job.name === 'Parcels';
            await submit({
                jobDefinition: jobDefinition,
                jobQueue: mega_queue,
                jobName: `OA_Fabric_${job.name}`,
                containerOverrides: {
                    command: ['node', 'fabric.js', ...job.args],
                    environment: [],
                    vcpus: big ? 16 : 8,
                    memory: big ? 110000 : 58000,
                },
                timeout: {
                    attemptDurationSeconds: 60 * 60 * 24 * 3, // 3 day hard cap, per layer
                },
                // Mega compute environment is on-demand (task.template.js), so
                // this should be rare - kept as a safety net for the odd
                // AWS-initiated host retirement. Auto-retry only that case;
                // any other failure (real bug, non-zero exit) still fails
                // immediately instead of burning another multi-hour attempt.
                retryStrategy: {
                    attempts: 2,
                    evaluateOnExit: [
                        { action: 'RETRY', onStatusReason: 'Host EC2*' },
                        { action: 'EXIT', onReason: '*' },
                    ],
                },
            });
        }

        return;
    } else if (event.type === 'cleanup') {
        params = {
            jobDefinition: jobDefinition,
            jobQueue: t3_queue,
            jobName: 'OA_Cleanup',
            containerOverrides: {
                command: ['node', 'cleanup.js'],
                environment: [],
            },
        };
    } else if (event.type === 'sources') {
        params = {
            jobDefinition: jobDefinition,
            jobQueue: t3_queue,
            jobName: 'OA_Sources',
            containerOverrides: {
                command: ['node', 'sources.js'],
                environment: [],
            },
        };
    } else {
        throw new Error('Unknown event type: ' + event.type);
    }

    await submit(params);
}
