import { interactive } from './lib/pre.js';
import { PromisePool } from '@supercharge/promise-pool';
import S3 from '@aws-sdk/client-s3';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
    options: {
        interactive: { type: 'boolean', short: 'i' },
        'dry-run': { type: 'boolean' },
        delete: { type: 'boolean' }
    },
    strict: false
});

if (import.meta.url === `file://${process.argv[1]}`) {
    if (args.interactive) {
        await interactive();
    }
    cli().catch((err) => {
        console.error(err);
        // eslint-disable-next-line n/no-process-exit
        process.exit(1);
    });
}

async function cli() {
    if (!process.env.StackName) process.env.StackName = 'batch-prod';
    if (!process.env.Bucket) process.env.Bucket = 'v2.openaddresses.io';
    if (!process.env.R2Bucket) process.env.R2Bucket = 'openaddresses';
    if (!process.env.SharedSecret) throw new Error('No SharedSecret env var defined');
    if (!process.env.OA_API) throw new Error('No OA_API env var defined');

    const dryRun = isDryRun(args);
    if (dryRun) console.error('ok - DRY RUN MODE: nothing will be deleted, pass --delete to delete');

    const OA = (await import('@openaddresses/lib')).default;
    const oa = new OA({
        url: process.env.OA_API,
        secret: process.env.SharedSecret
    });

    const s3 = new S3.S3Client({ region: process.env.AWS_DEFAULT_REGION });
    const r2 = new S3.S3Client({
        region: 'auto',
        forcePathStyle: true,
        credentials: {
            accessKeyId: process.env.R2_ACCESS_KEY_ID,
            secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
        },
        endpoint: `https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`
    });

    const stats = { kept: 0, pruned: 0, errors: 0, deduped: 0, orphaned: 0, failed: 0 };
    if (dryRun) stats.dryRun = { seen: new Set(), reasons: {} };

    // Each phase runs independently - this job makes thousands of sequential
    // API calls (@openaddresses/lib fetches a schema per query-param call, on
    // top of the real request), and at that volume a single transient failure
    // (network blip, an occasional API 500) is expected, not exceptional.
    // Phases are individually idempotent, so letting one fail shouldn't cost
    // the others their weekly chance to run.
    const phases = [
        ['pruneByRetention', () => pruneByRetention(oa, s3, r2, dryRun, stats)],
        ['pruneOrphanedJobs', () => pruneOrphanedJobs(oa, s3, r2, dryRun, stats)],
        ['pruneFailedJobs', () => pruneFailedJobs(oa, s3, r2, dryRun, stats)],
        ['pruneNonLiveRuns', () => pruneNonLiveRuns(oa, s3, r2, dryRun, stats)],
        ['sweepEmptyRuns', () => sweepEmptyRuns(oa, dryRun, stats)]
    ];

    for (const [name, phase] of phases) {
        try {
            await phase();
        } catch (err) {
            console.error(`not ok - ${name} failed, continuing to next phase:`, err);
            stats.errors++;
        }
    }

    console.error([
        'ok - cleanup complete:',
        `kept=${stats.kept}`,
        `pruned=${stats.pruned}`,
        `deduped=${stats.deduped}`,
        `orphaned=${stats.orphaned}`,
        `failed=${stats.failed}`,
        `errors=${stats.errors}`
    ].join(' '));

    if (dryRun) {
        for (const [reason, total] of Object.entries(stats.dryRun.reasons)) {
            console.error(`dry-run - ${reason}: ${total.jobs} jobs, ${(total.bytes / 1e9).toFixed(1)} GB`);
        }
    }

    // Let AWS Batch mark the job as failed instead of silently succeeding
    if (stats.errors) process.exitCode = 1;
}

// Deletions can't be undone, so they have to be asked for explicitly
export function isDryRun(args) {
    return !args.delete || !!args['dry-run'];
}

// ---- Retention-based pruning of live successful jobs ----

async function pruneByRetention(oa, s3, r2, dryRun, stats) {
    const datas = await oa.cmd('data', 'list');
    console.error(`ok - found ${datas.length} active sources`);

    for (const data of datas) {
        try {
            const history = await oa.cmd('data', 'history', { ':data': data.id });
            const jobs = history.jobs || [];
            if (jobs.length === 0) continue;

            await addChecksums(s3, jobs);

            const toPrune = selectJobsToPrune(jobs, data.job);
            stats.kept += jobs.length - toPrune.length;

            if (toPrune.length === 0) continue;

            const toDelete = [];
            for (const job of toPrune) {
                if (job._reason === 'duplicate') stats.deduped++;
                stats.pruned++;
                toDelete.push(job);
            }

            await deleteJobsBatch(oa, s3, r2, toDelete, dryRun, stats);
        } catch (err) {
            console.error(`not ok - error processing data ${data.id} (${data.source}): ${err.message}`);
            stats.errors++;
        }
    }
}

/**
 * Retention policy:
 * - Always keep the active job (referenced by results.job)
 * - Keep all jobs from the last 3 months
 * - Keep 1 job per month beyond 3 months
 * - Remove duplicates: identical output to the next newer successful job
 *
 * `jobs` must be ordered newest first, as returned by the data history API
 */
export function selectJobsToPrune(jobs, activeJobId) {
    const now = new Date();
    const threeMonthsAgo = new Date(now);
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    // First pass: mark duplicates
    const duplicates = new Set();
    const successful = jobs.filter((job) => job.status === 'Success');
    for (let i = 1; i < successful.length; i++) {
        const job = successful[i];
        const newer = successful[i - 1];
        if (job.id === activeJobId) continue;
        if (job.checksum && job.checksum === newer.checksum && hasAllOutputs(newer, job)) {
            duplicates.add(job.id);
        }
    }

    // Second pass: time-based retention on non-duplicates
    // - Keep all jobs from last 3 months
    // - Keep 1 job per month beyond 3 months
    const kept = new Set();
    kept.add(activeJobId);

    const monthlyKept = new Map();

    for (const job of jobs) {
        if (job.id === activeJobId) { kept.add(job.id); continue; }
        if (duplicates.has(job.id)) continue;

        const created = new Date(job.created);

        if (created >= threeMonthsAgo) {
            kept.add(job.id);
        } else {
            const bucket = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
            if (!monthlyKept.has(bucket)) {
                monthlyKept.set(bucket, job.id);
                kept.add(job.id);
            }
        }
    }

    return jobs
        .filter((j) => !kept.has(j.id))
        .map((j) => {
            j._reason = duplicates.has(j.id) ? 'duplicate' : 'retention';
            return j;
        });
}

function hasAllOutputs(job, other) {
    return Object.entries(other.output || {}).every(([key, exists]) => !exists || job.output?.[key]);
}

/**
 * Set `checksum` on successful jobs that might be duplicates of a neighbor. Only
 * jobs with the same feature count as their neighbor are looked up in S3.
 */
export async function addChecksums(s3, jobs) {
    const successful = jobs.filter((job) => job.status === 'Success' && job.output?.output);
    const candidates = successful.filter((job, i) => {
        return job.count === successful[i - 1]?.count || job.count === successful[i + 1]?.count;
    });

    const { errors } = await PromisePool
        .for(candidates)
        .withConcurrency(10)
        .process(async (job) => {
            const head = await headJobFile(s3, job, 'source.geojson.gz');
            if (head) job.checksum = `${head.ETag}:${head.ContentLength}`;
        });

    if (errors.length) throw errors[0].raw;
}

async function headJobFile(s3, job, file) {
    try {
        return await s3.send(new S3.HeadObjectCommand({
            Bucket: process.env.Bucket,
            Key: `${process.env.StackName}/job/${job.id}/${file}`
        }));
    } catch (err) {
        // Without s3:ListBucket a missing object is reported as a 403
        if ([403, 404].includes(err.$metadata?.httpStatusCode)) return null;
        throw err;
    }
}

function jobFiles(job) {
    const files = [];
    if (job.output?.cache) files.push('cache.zip');
    if (job.output?.output) files.push('source.geojson.gz');
    if (job.output?.validated) files.push('validated.geojson.gz');
    if (job.output?.preview) files.push('source.png');
    if (job.output?.pmtiles) files.push('source.pmtiles');
    return files;
}

async function reportDryRun(s3, jobs, stats) {
    // A job can match more than one phase, only count it once
    const unseen = jobs.filter((job) => !stats.dryRun.seen.has(job.id));
    for (const job of unseen) stats.dryRun.seen.add(job.id);

    await PromisePool
        .for(unseen)
        .withConcurrency(10)
        .process(async (job) => {
            let bytes = 0;
            for (const file of jobFiles(job)) {
                bytes += (await headJobFile(s3, job, file))?.ContentLength || 0;
            }

            const total = stats.dryRun.reasons[job._reason] ||= { jobs: 0, bytes: 0 };
            total.jobs++;
            total.bytes += bytes;
            console.error(`dry-run - would delete job ${job.id} (${job._reason}, ${bytes} bytes)`);
        });
}

// ---- Orphaned job cleanup ----

async function pruneOrphanedJobs(oa, s3, r2, dryRun, stats) {
    console.error('ok - cleaning up orphaned jobs');

    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const before = threeMonthsAgo.toISOString().split('T')[0];

    let cursor;
    while (true) {
        const params = { before, limit: 100, count: false };
        if (cursor !== undefined) params.cursor = cursor;
        const result = await oa.cmd('job', 'orphaned', params);
        const jobs = result.jobs || [];
        if (jobs.length === 0) break;

        const toDelete = jobs.map((j) => ({ ...j, _reason: 'orphaned' }));
        stats.orphaned += toDelete.length;
        await deleteJobsBatch(oa, s3, r2, toDelete, dryRun, stats);

        cursor = jobs[jobs.length - 1].id;
        if (jobs.length < 100) break;
    }
}

// ---- Failed job cleanup ----

async function pruneFailedJobs(oa, s3, r2, dryRun, stats) {
    console.error('ok - cleaning up old failed jobs');

    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const before = threeMonthsAgo.toISOString().split('T')[0];

    let cursor;
    while (true) {
        const params = { status: 'Fail', before, live: true, limit: 100, count: false };
        if (cursor !== undefined) params.cursor = cursor;
        const result = await oa.cmd('job', 'list', params);
        const jobs = result.jobs || [];
        if (jobs.length === 0) break;

        const toDelete = jobs.map((j) => ({ ...j, _reason: 'failed' }));
        stats.failed += toDelete.length;
        await deleteJobsBatch(oa, s3, r2, toDelete, dryRun, stats);

        cursor = jobs[jobs.length - 1].id;
        if (jobs.length < 100) break;
    }
}

// ---- Non-live run cleanup ----

async function pruneNonLiveRuns(oa, s3, r2, dryRun, stats) {
    console.error('ok - cleaning up non-live runs');

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const before = sevenDaysAgo.toISOString().split('T')[0];

    let cursor;
    while (true) {
        const params = { live: false, before, limit: 100, count: false };
        if (cursor !== undefined) params.cursor = cursor;
        const result = await oa.cmd('run', 'list', params);
        const runs = result.runs || [];
        if (runs.length === 0) break;

        for (const run of runs) {
            try {
                const runJobs = await oa.cmd('run', 'jobs', { ':run': run.id });
                const jobs = runJobs.jobs || runJobs || [];

                if (jobs.length === 0) continue;

                const toDelete = jobs.map((j) => ({ ...j, _reason: 'non-live' }));
                stats.pruned += toDelete.length;
                await deleteJobsBatch(oa, s3, r2, toDelete, dryRun, stats);
            } catch (err) {
                console.error(`not ok - error cleaning non-live run ${run.id}: ${err.message}`);
                stats.errors++;
            }
        }

        cursor = runs[runs.length - 1].id;
        if (runs.length < 100) break;
    }
}

// ---- Empty run sweep ----

async function sweepEmptyRuns(oa, dryRun, stats) {
    console.error('ok - sweeping empty runs');

    // Recently created runs may not have had their jobs added yet
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const before = sevenDaysAgo.toISOString().split('T')[0];

    let cursor;
    let swept = 0;
    while (true) {
        const params = { empty: true, before, limit: 100, count: false };
        if (cursor !== undefined) params.cursor = cursor;
        const result = await oa.cmd('run', 'list', params);
        const runs = result.runs || [];
        if (runs.length === 0) break;

        for (const run of runs) {
            if (run.jobs === 0 || run.jobs === null) {
                if (dryRun) {
                    console.error(`dry-run - would delete empty run ${run.id}`);
                } else {
                    try {
                        await oa.cmd('run', 'delete', { ':run': run.id });
                        console.error(`ok - deleted empty run ${run.id}`);
                        swept++;
                    } catch (err) {
                        console.error(`not ok - failed to delete run ${run.id}: ${err.message}`);
                        stats.errors++;
                    }
                }
            }
        }

        cursor = runs[runs.length - 1].id;
        if (runs.length < 100) break;
    }

    console.error(`ok - swept ${swept} empty runs`);
}

// ---- Batch deletion with concurrency ----

/**
 * Delete a batch of jobs: S3 assets, R2 assets, then DB rows.
 * Uses DeleteObjects (up to 1000 keys) and PromisePool for concurrency.
 * If S3 or R2 fails for a job, skip the DB delete — next week retries.
 */
async function deleteJobsBatch(oa, s3, r2, jobs, dryRun, stats) {
    if (dryRun) {
        await reportDryRun(s3, jobs, stats);
        return;
    }

    // Build per-job key lists
    const jobKeys = jobs.map((job) => {
        const prefix = `${process.env.StackName}/job/${job.id}/`;
        const r2Prefix = `v2.openaddresses.io/${prefix}`;
        const keys = jobFiles(job);
        return {
            job,
            s3Keys: keys.map((k) => ({ Key: `${prefix}${k}` })),
            r2Keys: keys.map((k) => ({ Key: `${r2Prefix}${k}` }))
        };
    });

    // Batch S3 deletes (up to 1000 keys per call)
    const allS3Keys = jobKeys.flatMap((jk) => jk.s3Keys);
    const s3Failed = new Set();
    for (let i = 0; i < allS3Keys.length; i += 1000) {
        const batch = allS3Keys.slice(i, i + 1000);
        try {
            const result = await s3.send(new S3.DeleteObjectsCommand({
                Bucket: process.env.Bucket,
                Delete: { Objects: batch, Quiet: true }
            }));
            if (result.Errors) {
                for (const err of result.Errors) {
                    console.error(`not ok - s3 delete failed: ${err.Key}: ${err.Message}`);
                    const match = err.Key.match(/job\/(\d+)\//);
                    if (match) s3Failed.add(parseInt(match[1]));
                }
            }
        } catch (err) {
            console.error(`not ok - s3 batch delete failed: ${err.message}`);
            for (const key of batch) {
                const match = key.Key.match(/job\/(\d+)\//);
                if (match) s3Failed.add(parseInt(match[1]));
            }
        }
    }

    // Batch R2 deletes (up to 1000 keys per call)
    const allR2Keys = jobKeys.flatMap((jk) => jk.r2Keys);
    const r2Failed = new Set();
    for (let i = 0; i < allR2Keys.length; i += 1000) {
        const batch = allR2Keys.slice(i, i + 1000);
        try {
            const result = await r2.send(new S3.DeleteObjectsCommand({
                Bucket: process.env.R2Bucket,
                Delete: { Objects: batch, Quiet: true }
            }));
            if (result.Errors) {
                for (const err of result.Errors) {
                    console.error(`not ok - r2 delete failed: ${err.Key}: ${err.Message}`);
                    const match = err.Key.match(/job\/(\d+)\//);
                    if (match) r2Failed.add(parseInt(match[1]));
                }
            }
        } catch (err) {
            console.error(`not ok - r2 batch delete failed: ${err.message} (bucket=${process.env.R2Bucket}, endpoint=https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com)`);
            for (const key of batch) {
                const match = key.Key.match(/job\/(\d+)\//);
                if (match) r2Failed.add(parseInt(match[1]));
            }
        }
    }

    // Delete DB rows only for jobs where both S3 and R2 succeeded
    await PromisePool
        .for(jobs)
        .withConcurrency(20)
        .process(async (job) => {
            if (s3Failed.has(job.id) || r2Failed.has(job.id)) {
                console.error(`not ok - skipping db delete for job ${job.id}: storage delete failed, will retry next run`);
                stats.errors++;
                return;
            }

            try {
                await oa.cmd('job', 'delete', { ':job': job.id });
                console.error(`ok - deleted job ${job.id} (${job._reason})`);
            } catch (err) {
                console.error(`not ok - db delete failed for job ${job.id}: ${err.message}`);
                stats.errors++;
            }
        });
}
