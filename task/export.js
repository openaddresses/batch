import { interactive } from './lib/pre.js';

import Meta from './lib/meta.js';
import { spawn } from 'node:child_process';
import { pipeline } from 'stream/promises';
import fs from 'fs';
import path from 'path';
import S3 from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { Unzip } from 'zlib';
import { ZipArchive } from 'archiver';
import { parseArgs } from 'node:util';

const s3 = new S3.S3Client({
    region: process.env.AWS_DEFAULT_REGION
});

const r2 = new S3.S3Client({
    region: 'auto',
    credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
    },
    endpoint: `https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`
});

const DRIVE = '/tmp';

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
        message: 'OA Export ID',
        name: 'OA_EXPORT_ID'
    }]);

    return cli();
}

async function cli() {
    if (!process.env.StackName) process.env.StackName = 'batch-prod';
    if (!process.env.Bucket) process.env.Bucket = 'v2.openaddreses.io';

    if (!process.env.SharedSecret) throw new Error('No SharedSecret env var defined');
    if (!process.env.OA_EXPORT_ID) throw new Error('No OA_EXPORT_ID env var defined');
    if (!process.env.OA_API) throw new Error('No OA_API env var defined');

    const meta = new Meta();

    const OA = (await import('@openaddresses/lib')).default;
    const oa = new OA({
        url: process.env.OA_API,
        secret: process.env.SharedSecret
    });

    try {
        await meta.load();
        await meta.protection(true);

        const exp = await oa.cmd('export', 'get', {
            ':exportid': parseInt(process.env.OA_EXPORT_ID)
        });

        const job = await oa.cmd('job', 'get', {
            ':job': exp.job_id
        });

        const update = {
            ':exportid': parseInt(process.env.OA_EXPORT_ID),
            status: 'Running'
        };

        if (process.env.AWS_BATCH_JOB_ID) {
            update.loglink = meta.loglink;
        }

        await oa.cmd('export', 'update', update);

        const tmp = path.resolve(DRIVE, Math.random().toString(36).substring(2, 15));
        await fs.promises.mkdir(path.resolve(tmp, './export'), { recursive: true });

        console.error(`ok - tmp: ${tmp}`);

        console.error(`ok - fetching ${process.env.Bucket}/${process.env.StackName}/job/${exp.job_id}/source.geojson.gz`);
        const loc = await get_source(tmp, exp.job_id);
        console.error(`ok - fetched: ${loc}`);

        await convert(tmp, loc, exp, job);
        console.error('ok - converted');

        const s3uploader = new Upload({
            client: s3,
            params: {
                ContentType: 'application/zip',
                Bucket: process.env.Bucket,
                Key: `${process.env.StackName}/export/${exp.id}/export.zip`,
                Body: fs.createReadStream(path.resolve(tmp, 'export.zip'))
            }
        });

        await s3uploader.done();

        console.error(`ok - uploaded: s3://${process.env.Bucket}/${process.env.StackName}/export/${exp.id}/export.zip`);

        const r2uploader = new Upload({
            client: r2,
            params: {
                ContentType: 'application/zip',
                Bucket: process.env.R2Bucket,
                Key: `v2.openaddresses.io/${process.env.StackName}/export/${exp.id}/export.zip`,
                Body: fs.createReadStream(path.resolve(tmp, 'export.zip'))
            }
        });

        await r2uploader.done();

        console.error(`ok - uploaded: r2://${process.env.R2Bucket}/v2.openaddresses.io/${process.env.StackName}/export/${exp.id}/export.zip`);

        await oa.cmd('export', 'update', {
            ':exportid': process.env.OA_EXPORT_ID,
            size: fs.statSync(path.resolve(tmp, 'export.zip')).size,
            status: 'Success'
        });

        console.error('ok - done');
        await meta.protection(false);
    } catch (err) {
        console.error(err);

        try {
            await oa.cmd('export', 'update', {
                ':exportid': parseInt(process.env.OA_EXPORT_ID),
                status: 'Fail'
            });
        } finally {
            await meta.protection(false);
            // eslint-disable-next-line n/no-process-exit
            process.exit(1);
        }
    }
}

function archive(tmp) {
    return new Promise((resolve, reject) => {
        const output = fs.createWriteStream(path.resolve(tmp, 'export.zip'))
            .on('error', (err) => {
                console.error('not ok - ' + err.message);
                return reject(err);
            }).on('close', () => {
                return resolve(path.resolve(tmp, 'export.zip'));
            });

        const arch = new ZipArchive({
            zlib: { level: 9 }
        }).on('warning', (err) => {
            console.error('not ok - WARN: ' + err);
        }).on('error', (err) => {
            return reject(err);
        });

        arch.pipe(output);

        for (const f of fs.readdirSync(path.resolve(tmp, './export'))) {
            arch.file(path.resolve(path.resolve(tmp, './export', f)), {
                name: f
            });
        }

        arch.finalize();
    });
}

export async function convert(tmp, loc, exp, job) {
    let timeout = 600000;
    if (
        job.source_name.match(/statewide$/)
        || job.source_name.match(/provincewide$/)
        || job.source_name.match(/regionwide$/)
    ) {
        timeout = timeout * 2;
    } else if (job.source_name.match(/countrywide$/)) {
        timeout = timeout * 4;
    }

    if (!['shapefile', 'csv'].includes(exp.format)) throw new Error(`Unsupported export format: ${exp.format}`);

    const format = exp.format === 'shapefile' ? 'ESRI Shapefile' : 'CSV';
    const ext = exp.format === 'shapefile' ? 'shp' : 'csv';

    const ogrargs = ['-f', format, '-skipfailures', path.resolve(tmp, './export', `export.${ext}`), loc];
    if (exp.format === 'csv') {
        ogrargs.push('-lco', job.layer === 'addresses' ? 'GEOMETRY=AS_XY' : 'GEOMETRY=AS_WKT');
    }

    await new Promise((resolve, reject) => {
        spawn('ogr2ogr', ogrargs, {
            timeout,
            stdio: ['ignore', 'ignore', 'inherit']
        }).on('error', reject).on('close', (code, signal) => {
            if (code === 0) return resolve();
            return reject(new Error(`ogr2ogr exited with ${signal || `code ${code}`}`));
        });
    });

    return await archive(tmp);
}

async function get_source(tmp, jobid) {
    await pipeline(
        (await s3.send(new S3.GetObjectCommand({
            Bucket: process.env.Bucket,
            Key: `${process.env.StackName}/job/${jobid}/source.geojson.gz`
        }))).Body,
        new Unzip(),
        fs.createWriteStream(path.resolve(tmp, 'source.geojson'))
    );

    return path.resolve(tmp, 'source.geojson');
}
