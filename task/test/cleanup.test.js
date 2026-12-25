import test from 'node:test';
import assert from 'node:assert/strict';
import { selectJobsToPrune, addChecksums, isDryRun } from '../cleanup.js';

function makeJob(id, daysAgo, { count = 100, size = 5000 } = {}) {
    const created = new Date();
    created.setDate(created.getDate() - daysAgo);
    return {
        id, created: created.toISOString(), count, status: 'Success',
        checksum: `${count}:${size}`, output: { output: true }
    };
}

test('selectJobsToPrune - keeps active job regardless of age', () => {
    const jobs = [
        makeJob(1, 0),
        makeJob(2, 400, { count: 999 }) // very old, but it's the active job
    ];

    const pruned = selectJobsToPrune(jobs, 2);
    const prunedIds = pruned.map((j) => j.id);

    assert.ok(!prunedIds.includes(2), 'active job is never pruned');
});

test('selectJobsToPrune - keeps all jobs within 3 months', () => {
    const jobs = [
        makeJob(1, 1, { count: 10 }),
        makeJob(2, 30, { count: 20 }),
        makeJob(3, 60, { count: 30 }),
        makeJob(4, 89, { count: 40 })
    ];

    const pruned = selectJobsToPrune(jobs, 1);

    assert.equal(pruned.length, 0, 'nothing pruned within 3 months');
});

test('selectJobsToPrune - keeps one per month for 3-12 months', () => {
    // Two jobs in the same month, ~5 months ago — use absolute dates so the
    // test doesn't become flaky when relative offsets straddle a month boundary
    const jobs = [
        makeJob(1, 1),
        { id: 2, created: '2025-10-05T00:00:00Z', count: 50, status: 'Success', output: { output: true } },
        { id: 3, created: '2025-10-20T00:00:00Z', count: 60, status: 'Success', output: { output: true } }
    ];

    const pruned = selectJobsToPrune(jobs, 1);

    // One of job 2 or 3 should be kept (first seen = job 2), the other pruned
    assert.equal(pruned.length, 1, 'one of two same-month jobs pruned');
    assert.equal(pruned[0].id, 3, 'older same-month job is pruned');
    assert.equal(pruned[0]._reason, 'retention', 'reason is retention');
});

test('selectJobsToPrune - keeps one per month even beyond 12 months', () => {
    // Two jobs from different months ~18 months ago
    const jobs = [
        makeJob(1, 1),                          // recent, active
        makeJob(2, 540, { count: 10 }),          // ~18 months ago
        makeJob(3, 570, { count: 20 })           // ~19 months ago, different month
    ];

    const pruned = selectJobsToPrune(jobs, 1);

    assert.equal(pruned.length, 0, 'both old jobs kept (different months)');
});

test('selectJobsToPrune - prunes second job in same old month', () => {
    // Two jobs with explicit dates in the same month, well beyond 3 months ago
    const makeOldJob = (id, dateStr, count) => ({
        id, created: dateStr, count, status: 'Success', output: { output: true }
    });

    const jobs = [
        makeJob(1, 1),                                          // recent, active
        makeOldJob(2, '2024-06-05T00:00:00Z', 10),             // Jun 2024
        makeOldJob(3, '2024-06-20T00:00:00Z', 20)              // Jun 2024, same month
    ];

    const pruned = selectJobsToPrune(jobs, 1);

    assert.equal(pruned.length, 1, 'one of two same-month old jobs pruned');
    assert.equal(pruned[0].id, 3, 'later-listed same-month job is pruned');
});

test('selectJobsToPrune - detects duplicates by checksum', () => {
    const jobs = [
        makeJob(1, 1, { count: 100, size: 5000 }),
        makeJob(2, 30, { count: 100, size: 5000 }),  // same count+size as job 1
        makeJob(3, 60, { count: 100, size: 5000 })   // same count+size as job 2
    ];

    const pruned = selectJobsToPrune(jobs, 1);
    const prunedIds = pruned.map((j) => j.id);

    assert.ok(prunedIds.includes(2), 'duplicate job 2 is pruned');
    assert.ok(prunedIds.includes(3), 'duplicate job 3 is pruned');
    assert.ok(pruned.every((j) => j._reason === 'duplicate'), 'all marked as duplicate');
});

test('selectJobsToPrune - does not mark active job as duplicate', () => {
    const jobs = [
        makeJob(1, 1, { count: 100, size: 5000 }),
        makeJob(2, 30, { count: 100, size: 5000 })  // same as job 1, but job 2 is active
    ];

    const pruned = selectJobsToPrune(jobs, 2);
    const prunedIds = pruned.map((j) => j.id);

    assert.ok(!prunedIds.includes(2), 'active job not pruned even if duplicate');
});

test('selectJobsToPrune - different checksum is not a duplicate', () => {
    const jobs = [
        makeJob(1, 1, { count: 100, size: 5000 }),
        makeJob(2, 30, { count: 100, size: 6000 })  // same count, different size
    ];

    const pruned = selectJobsToPrune(jobs, 1);

    assert.equal(pruned.length, 0, 'not a duplicate when checksums differ');
});

test('selectJobsToPrune - missing checksum is not treated as duplicate', () => {
    const jobs = [makeJob(1, 1), makeJob(2, 30)];
    for (const job of jobs) delete job.checksum;

    assert.equal(selectJobsToPrune(jobs, 1).length, 0);
});

test('selectJobsToPrune - failed job does not break a run of duplicates', () => {
    const jobs = [makeJob(1, 1), { ...makeJob(2, 8), status: 'Fail' }, makeJob(3, 15)];

    assert.deepEqual(selectJobsToPrune(jobs, 1).map((j) => j.id), [3]);
});

test('selectJobsToPrune - keeps duplicate with an output the newer job lacks', () => {
    const jobs = [makeJob(1, 1), { ...makeJob(2, 30), output: { output: true, pmtiles: true } }];

    assert.equal(selectJobsToPrune(jobs, 1).length, 0);
});

test('addChecksums - only looks up jobs sharing a count with a neighbor', async () => {
    const jobs = [makeJob(1, 1), makeJob(2, 8), makeJob(3, 15, { count: 5 }), makeJob(4, 22, { count: 6 })];
    for (const job of jobs) delete job.checksum;

    const keys = [];
    await addChecksums({
        send: async (command) => {
            keys.push(command.input.Key);
            if (command.input.Key.includes('/job/2/')) {
                throw Object.assign(new Error('missing'), { $metadata: { httpStatusCode: 404 } });
            }
            return { ETag: '"abc"', ContentLength: 10 };
        }
    }, jobs);

    assert.equal(keys.length, 2);
    assert.equal(jobs[0].checksum, '"abc":10');
    assert.equal(jobs[1].checksum, undefined);
});

test('selectJobsToPrune - empty job list', () => {
    const pruned = selectJobsToPrune([], 1);

    assert.equal(pruned.length, 0, 'no jobs to prune');
});

test('selectJobsToPrune - single job (active)', () => {
    const jobs = [makeJob(1, 500)];

    const pruned = selectJobsToPrune(jobs, 1);

    assert.equal(pruned.length, 0, 'single active job is kept');
});

test('selectJobsToPrune - mixed retention and duplicates', () => {
    const jobs = [
        makeJob(1, 1, { count: 200, size: 8000 }),      // recent, active
        makeJob(2, 10, { count: 200, size: 8000 }),      // recent duplicate
        makeJob(3, 50, { count: 150, size: 7000 }),      // recent, different data
        makeJob(4, 150, { count: 150, size: 7000 }),     // 5mo ago, duplicate of job 3
        makeJob(5, 160, { count: 120, size: 6000 }),     // 5mo ago, same month as job 4
        makeJob(6, 200, { count: 110, size: 5500 }),     // ~7mo ago
        makeJob(7, 500, { count: 80, size: 4000 })       // ~17mo ago
    ];

    const pruned = selectJobsToPrune(jobs, 1);
    const prunedIds = pruned.map((j) => j.id);
    const keptIds = jobs.map((j) => j.id).filter((id) => !prunedIds.includes(id));

    assert.ok(keptIds.includes(1), 'active job kept');
    assert.ok(keptIds.includes(3), 'recent unique job kept');
    assert.ok(prunedIds.includes(2), 'recent duplicate pruned');
    assert.ok(prunedIds.includes(4), 'old duplicate pruned');
    assert.ok(keptIds.includes(7), 'yearly representative kept');
});

test('isDryRun - only deletes when asked to', () => {
    assert.equal(isDryRun({}), true);
    assert.equal(isDryRun({ delete: true }), false);
    assert.equal(isDryRun({ delete: true, 'dry-run': true }), true);
});
