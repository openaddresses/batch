import fs from 'fs';
import path from 'path';
import Job from '../lib/job.js';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import stream from 'stream';
import S3 from '@aws-sdk/client-s3';

test('Job#compress', async () => {
    try {
        const job = new Job(true, 1);

        fs.writeFileSync(path.resolve(job.tmp, 'out.geojson'), 'test-string');

        assert.ok(await job.compress());
    } catch (err) {
        assert.ifError(err);
    }
});

test('Job#s3_down', async () => {
    try {
        const job = new Job(true, 1);

        job.source = 'http://example.com';
        job.layer = 'addresses';
        job.name = 'county';

        job.specific = JSON.parse(fs.readFileSync(new URL('./fixtures/us-or-clackamas.json', import.meta.url))).layers.addresses[0];

        mock.method(S3.S3Client.prototype, 'send', (command) => {
            assert.ok(command instanceof S3.GetObjectCommand);
            assert.deepEqual(command.input, {
                Bucket: 'data.openaddresses.io',
                Key: 'cache/us-or-clackamas.zip'
            });

            return {
                Body: new stream.Readable({
                    read: function() {
                        this.push('123');
                        this.push(null);
                    }
                })
            };
        });

        await job.s3_down();

        assert.equal(job.specific.protocol, 'file', 'protocol: file');
        assert.ok(job.specific.data.match(/file:\/\//), 'data: <file://> prefix');
    } catch (err) {
        assert.ifError(err);
    }

    mock.restoreAll();
});
