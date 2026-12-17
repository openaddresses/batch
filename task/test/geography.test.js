import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceFromPath, countryFromSourcePath, addGeography } from '../lib/geography.js';
import { buildShardFeatures } from '../lib/process-shard.js';

function feature(props, coords = [-93.5, 45]) {
    return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } };
}

const square = {
    type: 'Polygon',
    coordinates: [[[-97, 43], [-90, 43], [-90, 49], [-97, 49], [-97, 43]]]
};
const boundaries = {
    region: [{ code: 'us-mn', name: 'Minnesota', bbox: [-97, 43, -90, 49], geometry: square }],
    district: []
};

test('countryFromSourcePath reads the leading country segment', () => {
    assert.equal(countryFromSourcePath('us/mn/statewide.geojson'), 'US');
    assert.equal(countryFromSourcePath('statewide.geojson'), null);
});

test('addGeography sets country and ISO 3166-2 region', () => {
    const f = addGeography(feature({}), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
    assert.equal(f.properties.region, 'US-MN');
});

test('addGeography prefers a country the source conform produced', () => {
    const f = addGeography(feature({ country: 'ca' }), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'CA');
    assert.equal(f.properties.region, '', 'boundary is in the US, not CA');
});

test('addGeography ignores a conform country that is not a 2-letter code', () => {
    const f = addGeography(feature({ country: 'United States' }), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
});

test('addGeography falls back to the boundary country when the path has none', () => {
    const f = addGeography(feature({}), 'statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
    assert.equal(f.properties.region, 'US-MN');
});

test('addGeography leaves region blank when the boundary is in another country', () => {
    const f = addGeography(feature({}), 'ca/on/toronto.geojson', boundaries);
    assert.equal(f.properties.country, 'CA');
    assert.equal(f.properties.region, '');
});

test('addGeography leaves region blank outside every boundary', () => {
    const f = addGeography(feature({}, [10, 10]), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
    assert.equal(f.properties.region, '');
});

test('addGeography replaces whatever region the source gave', () => {
    for (const given of ['MN', 'Minnesota', 'mn ', 'Goodhue', 'us/mn/acog-counties', 'N/A']) {
        const f = addGeography(feature({ region: given }), 'us/mn/statewide.geojson', boundaries);
        assert.equal(f.properties.region, 'US-MN', given);
    }
});

test('addGeography blanks a region it cannot normalize', () => {
    const f = addGeography(feature({ region: 'ON' }, [10, 10]), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.region, '');
});

test('buildShardFeatures normalizes region on the emitted survivor', () => {
    const core = new Map([['us/mn/acog-counties.geojson', [feature({ number: '1', street: 'Main St', region: 'us/mn/acog-counties' })]]]);
    const [out] = buildShardFeatures(core, new Map(), boundaries);

    assert.equal(out.properties.region, 'US-MN');
    assert.equal(out.properties.country, 'US');
    assert.equal(out.properties.source, 'us/mn/acog-counties');
    assert.equal(out.properties.oa_backfill, undefined, 'region is derived, not backfilled');
});

test('sourceFromPath drops the .geojson extension', () => {
    assert.equal(sourceFromPath('us/mn/hennepin-addresses-county.geojson'), 'us/mn/hennepin-addresses-county');
});
