import Stats from '../lib/stats.js';
import test from 'node:test';
import assert from 'node:assert/strict';

test('Stats()', () => {
    try {
        new Stats();
        assert.fail();
    } catch (err) {
        assert.equal(err.message, 'Stats.file must be a URL');
    }

    try {
        new Stats('fake');
        assert.fail();
    } catch (err) {
        assert.equal(err.message, 'Stats.file must be a URL');
    }

    const stats = new Stats(new URL('./fixtures/addresses.geojson', import.meta.url), 'addresses');

    assert.ok(/\/fixtures\/addresses.geojson/.test(stats.file), 'stats.file: <geojson>');
    assert.deepEqual(stats.stats, {
        count: 0,
        bounds: [],
        addresses: {
            counts: {
                unit: 0,
                number: 0,
                street: 0,
                city: 0,
                district: 0,
                region: 0,
                postcode: 0
            },
            validity: {
                valid: 0,
                failures: {
                    geometry: 0,
                    number: 0,
                    street: 0
                }
            }
        }
    }, 'stats.stats: { ... }');
});

test('Stats#calc', async () => {
    const stats = new Stats(new URL('./fixtures/addresses.geojson', import.meta.url), 'addresses');

    try {
        await stats.calc();
    } catch (err) {
        assert.ifError(err);
    }

    assert.deepEqual(stats.stats.bounds, [-74.9834588, 40.0546411, -74.9679742, 40.0614019], 'Stats.stats.bounds: [ ... ]');
    assert.equal(stats.stats.count, 100, 'stats.stats.count: 100');

    assert.deepEqual(stats.stats.addresses, {
        counts: {
            unit: 0,
            number: 83,
            street: 100,
            city: 100,
            district: 0,
            region: 0,
            postcode: 0
        },
        validity: {
            valid: 83,
            failures: {
                geometry: 0,
                number: 17,
                street: 0
            }
        }
    }, 'stats.stats.addresses: { ... }');
});

test('Stats#calc - parcels', async () => {
    const stats = new Stats(new URL('./fixtures/parcels.geojson', import.meta.url), 'parcels');

    assert.deepEqual(stats.stats.parcels.counts, { owners: 0 }, 'stats.stats.parcels.counts: { owners: 0 }');

    try {
        await stats.calc();
    } catch (err) {
        assert.ifError(err);
    }

    assert.equal(stats.stats.count, 3, 'stats.stats.count: 3');
    assert.deepEqual(stats.stats.parcels.counts, { owners: 2 }, 'stats.stats.parcels.counts: { owners: 2 }');
});
