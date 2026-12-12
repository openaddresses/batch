import { interactive } from './lib/pre.js';

import Job from './lib/job.js';
import path from 'node:path';
import CP from 'child_process';
import fs from 'node:fs';
import Meta from './lib/meta.js';
import Tippecanoe from './lib/tippecanoe.js';
import { parseArgs } from 'node:util';

const config = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url)));

const { values: args } = parseArgs({
    options: {
        interactive: { type: 'boolean', short: 'i' }
    },
    strict: false
});

if (import.meta.url === `file://${process.argv[1]}`) {
    if (args.interactive) {
        prompt();
    } else {
        cli();
    }
}

async function prompt() {
    await interactive([{
        type: 'text',
        message: 'OA Job ID',
        name: 'OA_JOB_ID'
    }]);

    return cli();
}

async function cli() {
    if (!process.env.StackName) process.env.StackName = 'local';
    if (!process.env.Bucket) process.env.Bucket = 'v2.openaddresses.io';
    if (!process.env.R2Bucket) process.env.R2Bucket = 'openaddresses';

    if (!process.env.SharedSecret) throw new Error('No SharedSecret env var defined');
    if (!process.env.OA_JOB_ID) throw new Error('No OA_JOB_ID env var defined');

    if (!process.env.OA_API) throw new Error('No OA_API env var defined');

    const OA = (await import('@openaddresses/lib')).default;
    const oa = new OA({
        url: process.env.OA_API,
        secret: process.env.SharedSecret
    });

    const job = new Job(oa, process.env.OA_JOB_ID);

    flow(job).catch((err) => {
        console.error(err);
        throw err;
    });
}

async function flow(job) {
    let run = false;

    const meta = new Meta();

    try {
        await meta.load();
        await meta.protection(true);

        const update = {
            status: 'Running',
            version: config.version,
            output: job.assets
        };

        if (process.env.AWS_BATCH_JOB_ID) {
            update.loglink = meta.loglink;
        }

        await job.update(update);
        await job.get();
        run = await job.oa.cmd('run', 'get', {
            ':run': job.run
        });
        await job.fetch();

        await job.s3_down();
        await job.check_source();

        await process_job(job);

        const output = await Job.find('out.geojson', job.tmp);
        if (output.length !== 1) throw new Error('out.geojson not found');
        fs.renameSync(output[0], path.resolve(job.tmp, 'out.geojson'));

        try {
            const tc = new Tippecanoe();
            const geojsonPath = path.resolve(job.tmp, 'out.geojson');
            const pmtilesPath = path.resolve(job.tmp, 'source.pmtiles');
            await tc.tile(fs.createReadStream(geojsonPath), pmtilesPath, {
                layer: 'data',
                force: true,
                drop: true,
                zoom: { min: 0, max: 14 },
                std: true
            });
            console.error('ok - source.pmtiles generated');
        } catch (err) {
            console.error('warn - pmtiles generation failed:', err.message);
        }

        await job.validate();
        await job.compress();

        await job.upload();
        await job.update({
            status: 'Success',
            output: job.assets,
            count: job.count,
            bounds: job.bounds,
            stats: job.stats,
            size: job.size
        });

        try {
            // stats can fail if "Job does not match a live job"
            await job.check_stats(run, await job.compare());
        } catch (err) {
            console.error(err);
        }

        await meta.protection(false);
    } catch (err) {
        console.error(err);

        try {
            await job.fail(err, run);
        } catch (err) {
            console.error(err);
        } finally {
            await meta.protection(false);
            // eslint-disable-next-line n/no-process-exit
            process.exit(1);
        }
    }
}

function process_job(job) {
    return new Promise((resolve, reject) => {
        const source_path = path.resolve(job.tmp, 'source.json');
        fs.writeFileSync(source_path, JSON.stringify(job.source, null, 4));

        const task = CP.spawn('openaddr-process-one', [
            source_path,
            job.tmp,
            '--layer', job.layer,
            '--layersource', job.name,
            '--render-preview',
            '--protomaps-key', process.env.PROTOMAPS_KEY,
            '--verbose'
        ],{
            env: process.env
        });

        task.stderr.pipe(process.stderr);
        task.stdout.pipe(process.stdout);

        task.on('error', reject);

        task.on('close', (code, signal) => {
            const err = processExitError(code, signal);
            if (err) return reject(err);

            job.status = 'processed';

            return resolve(job.tmp);
        });
    });
}

/**
 * openaddr-process-one catches source errors itself and exits 0, so a
 * non-zero code or a signal means the process crashed or was killed
 * (e.g. SIGKILL from the OOM killer). Report that instead of the
 * downstream "out.geojson not found".
 *
 * @param {number|null} code Exit code, null if killed by a signal
 * @param {string|null} signal Signal name, null if exited normally
 * @returns {Error|null}
 */
function processExitError(code, signal) {
    if (signal) return new Error(`openaddr-process-one was killed by ${signal}`);
    if (code !== 0) return new Error(`openaddr-process-one exited with code ${code}`);
    return null;
}

export {
    Job,
    flow,
    processExitError
};
