import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProcStatus } from '../lib/tippecanoe.js';

test('parseProcStatus reads resident and peak resident memory in kB', () => {
    const status = [
        'Name:\ttippecanoe',
        'VmPeak:\t 9000000 kB',
        'VmHWM:\t 4200000 kB',
        'VmRSS:\t 3100000 kB',
        'Threads:\t8'
    ].join('\n');

    assert.deepEqual(parseProcStatus(status), { rssKb: 3100000, peakKb: 4200000 });
});

test('parseProcStatus returns nulls for fields it cannot find', () => {
    assert.deepEqual(parseProcStatus('Name:\ttippecanoe\nThreads:\t8\n'), { rssKb: null, peakKb: null });
    assert.deepEqual(parseProcStatus(''), { rssKb: null, peakKb: null });
});
