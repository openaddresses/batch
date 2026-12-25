import test from 'node:test';
import assert from 'assert';
import { sql } from 'drizzle-orm';
import Flight from './flight.js';

const flight = new Flight();

flight.init();
flight.takeoff();

const headers = { 'shared-secret': '123' };

test('seed runs, jobs and results', async () => {
    const pool = flight.config!.pool;

    // Run 1 has jobs, run 2 is empty
    await pool.execute(sql`INSERT INTO runs (live, created) VALUES (true, '2020-01-01'), (true, '2020-01-01')`);
    await pool.execute(sql`
        INSERT INTO job (run, created, source, source_name, layer, name, status, output, stats) VALUES
            (1, '2020-01-01', 'url', 'us/live', 'addresses', 'county', 'Success', '{"cache":false,"output":true,"preview":false,"validated":false}', NULL),
            (1, '2020-01-01', 'url', 'us/gone', 'addresses', 'county', 'Success', '{"cache":false,"output":true,"preview":false,"validated":false}', '{}'),
            (1, '2020-01-01', 'url', 'us/renamed', 'addresses', 'county', 'Success', '{"cache":false,"output":true,"preview":false,"validated":false}', '{}')
    `);
    // Job 3 is live data even though its names no longer match
    await pool.execute(sql`
        INSERT INTO results (source, layer, name, job) VALUES
            ('us/live', 'addresses', 'county', 1),
            ('us/other', 'addresses', 'county', 3)
    `);
});

test('GET: api/job/orphaned', async () => {
    const res = await flight.fetch('/api/job/orphaned?before=2021-01-01&count=false', { headers }, true);

    assert.deepEqual(res.body.jobs.map((job: { id: number }) => job.id), [2]);
});

test('GET: api/run?empty=true only returns runs without jobs', async () => {
    const res = await flight.fetch('/api/run?empty=true&before=2021-01-01', { headers }, true);

    assert.deepEqual(res.body.runs.map((run: { id: number; jobs: number }) => [run.id, run.jobs]), [[2, 0]]);
});

test('GET: api/run still hides runs without jobs', async () => {
    const res = await flight.fetch('/api/run', { headers }, true);

    assert.deepEqual(res.body.runs.map((run: { id: number }) => run.id), [1]);
});

test('GET: api/data/:data/history tolerates null stats', async () => {
    const res = await flight.fetch('/api/data/1/history', { headers }, true);

    assert.deepEqual(res.body.jobs[0].stats, {});
});

flight.landing();
