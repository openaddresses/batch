import Stats from '../lib/stats.js';
import test from 'node:test';
import assert from 'node:assert/strict';

test('Stats handles null/empty address properties', async () => {
    const stats = new Stats(new URL('./fixtures/addresses-with-nulls.geojson', import.meta.url), 'addresses');

    try {
        await stats.calc();
    } catch (err) {
        assert.ifError(err);
    }

    assert.equal(stats.stats.count, 3, 'stats.stats.count: 3 features');

    assert.deepEqual(stats.stats.addresses.counts, {
        unit: 0,
        number: 1,
        street: 1,
        city: 1,
        district: 0,
        region: 0,
        postcode: 0
    }, 'counts should ignore null/empty values and count only present trimmed values');
});
