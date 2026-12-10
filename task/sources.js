import { interactive } from './lib/pre.js';

import Meta from './lib/meta.js';
import os from 'os';
import fs from 'fs';
import { globSync } from 'glob';
import path from 'path';
import { pipeline } from 'stream/promises';
import extract from 'extract-zip';
import minimist from 'minimist';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url)));

const args = minimist(process.argv, {
    boolean: ['interactive'],
    alias: {
        interactive: 'i'
    }
});

async function prompt() {
    await interactive([{
        type: 'text',
        message: 'OA BRANCH',
        name: 'OA_BRANCH',
        default: 'master'
    }]);

    return cli();
}

async function cli() {
    if (!process.env.OA_API) throw new Error('No OA_API env var defined');
    if (!process.env.OA_BRANCH) throw new Error('No OA_BRANCH env var defined');
    if (!process.env.SharedSecret) throw new Error('No SharedSecret env var defined');
    if (!process.env.StackName) process.env.StackName = 'local';
    if (!process.env.Bucket) process.env.Bucket = 'v2.openaddresses.io';

    const tmp = path.resolve(os.tmpdir(), Math.random().toString(36).substring(2, 15));
    console.error(`ok - ${tmp}`);
    fs.mkdirSync(tmp);

    const meta = new Meta();
    const OA = (await import('@openaddresses/lib')).default;
    const oa = new OA({
        url: process.env.OA_API,
        secret: process.env.SharedSecret
    });

    try {
        await meta.load();
        await meta.protection(true);

        console.error('ok - fetching repo');
        await fetch_repo(tmp);
        console.error('ok - extracted repo');

        console.error('ok - fetching latest sha');
        const sha = await get_sha();
        console.error(`ok - ${sha}`);

        console.error('ok - listing jobs');
        const jobs = list(tmp, sha);
        console.error(`ok - ${jobs.length} jobs found`);

        // This task only enqueues work and exits; the jobs run afterwards.
        // Count what was enqueued so the summary line below can say so.
        const total = jobs.length;
        const runs = [];

        do {
            console.error('ok - creating run');
            const r = await oa.cmd('run', 'create', {
                live: true
            });
            runs.push(r.id);
            console.error(`ok - run: ${r.id} created`);

            console.error('ok - populating run');

            await oa.cmd('run', 'create_jobs', {
                ':run': r.id,
                jobs: jobs.splice(0, 50)
            });
            console.error('ok - run populated');
        } while (jobs.length);

        // Lines starting with "summary - " are included in the Slack
        // notification for this job (see BatchNotifyFunction).
        console.error(`summary - enqueued ${total} jobs in ${runs.length} runs (${runs[0]}-${runs[runs.length - 1]}) from openaddresses@${sha.substring(0, 7)}`);

        await meta.protection(false);
    } catch (err) {
        console.error(err);
        await meta.protection(false);
        throw err;
    }
}

// extract-zip has no fixed release for GHSA-jmr9-qjv8-65gv/GHSA-7pqw-9j4j-h8q3:
// a symlink entry's target is written to disk unvalidated, so a crafted zip can
// point it outside the extraction dir and have a later entry write through it.
// The repo zip we extract here has no legitimate reason to contain a symlink,
// so refuse the whole extraction if one shows up instead of trusting the lib.
const ZIP_MODE_IFMT = 61440;
const ZIP_MODE_IFLNK = 40960;

function rejectSymlinkEntries(entry) {
    const mode = (entry.externalFileAttributes >> 16) & 0xFFFF;
    if ((mode & ZIP_MODE_IFMT) === ZIP_MODE_IFLNK) {
        throw new Error(`refusing to extract symlink zip entry: ${entry.fileName}`);
    }
}

async function fetch_repo(tmp) {
    const url = `https://github.com/openaddresses/openaddresses/archive/${process.env.OA_BRANCH}.zip`;
    const res = await fetch(url);
    console.error(`ok - repo archive response: ${res.status}`);
    if (!res.ok || !res.body) throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);

    await pipeline(
        res.body,
        fs.createWriteStream(path.resolve(tmp, 'openaddresses.zip'))
    );
    console.error('ok - repo archive downloaded');

    await extract(path.resolve(tmp, 'openaddresses.zip'), {
        dir: path.resolve(tmp, 'openaddresses'),
        onEntry: rejectSymlinkEntries
    });
}

function list(tmp, sha) {
    const dir = fs.readdirSync(path.resolve(tmp, 'openaddresses'))[0];
    const globs = globSync('**/*.json', {
        nodir: true,
        cwd: path.resolve(tmp, 'openaddresses', dir, 'sources')
    });

    const jobs = [];
    for (const glob of globs) {
        try {
            const source = JSON.parse(String(fs.readFileSync(path.resolve(tmp, 'openaddresses', dir, 'sources', glob))));
            if (source.schema !== 2) continue;

            for (const layer of Object.keys(source.layers)) {
                for (const name of source.layers[layer]) {
                    jobs.push({
                        source: `https://raw.githubusercontent.com/openaddresses/openaddresses/${sha}/sources/${glob}`,
                        layer: layer,
                        name: name.name,
                        license: (name.license && typeof name.license === 'object') ? { ...name.license, website: name.website } : undefined
                    });
                }
            }
        } catch (err) {
            console.error(path.resolve(tmp, 'openaddresses', dir, 'sources', glob));
            console.error(err);
        }
    }

    return jobs;
}

async function get_sha() {
    const res = await fetch('https://api.github.com/repos/openaddresses/openaddresses/commits/master', {
        method: 'GET',
        headers: {
            'User-Agent': `OpenAddresses Task v${pkg.version}`
        }
    });

    if (res.status !== 200) throw new Error(await res.text());

    return (await res.json()).sha;
}

// Keep this at the bottom of the file: the await below suspends module
// evaluation, so any module-level const declared after it (e.g. ZIP_MODE_IFMT)
// would still be in its temporal dead zone when the task code first uses it.
if (import.meta.url === `file://${process.argv[1]}`) {
    // Await at the top level so a promise that never settles makes node exit
    // non-zero (13, "unsettled top-level await") instead of exiting 0 as soon
    // as the event loop drains - which Batch reports as SUCCEEDED, hiding a
    // run that created no jobs. A rejection exits 1 for the same reason.
    try {
        if (args.interactive) {
            await prompt();
        } else {
            await cli();
        }
    } catch (err) {
        console.error('not ok - sources task failed');
        console.error(err);
        process.exitCode = 1;
    }
}
