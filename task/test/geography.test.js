import test from 'node:test';
import assert from 'node:assert/strict';
import { isJunkRegion, preserveRawRegion, countryFromSourcePath, addGeography } from '../lib/geography.js';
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

test('isJunkRegion flags source paths and placeholders but not real names', () => {
    for (const junk of ['us/ok/acog-counties', 'au/qld/brisbane_city_council', '1/$state', 'N/A', 'n/a']) {
        assert.equal(isJunkRegion(junk), true, junk);
    }
    for (const fine of ['MN', 'Minnesota', 'Cataluña/Catalunya', 'Valle d\'Aosta/Vallée d\'Aoste', 'Mbombela/Umjindi', '', null, undefined]) {
        assert.equal(isJunkRegion(fine), false, String(fine));
    }
});

test('preserveRawRegion keeps the original and blanks junk', () => {
    const junk = preserveRawRegion(feature({ region: 'us/ok/acog-counties' }));
    assert.equal(junk.properties.region_raw, 'us/ok/acog-counties');
    assert.equal(junk.properties.region, '');

    const good = preserveRawRegion(feature({ region: 'mn ' }));
    assert.equal(good.properties.region_raw, 'mn ');
    assert.equal(good.properties.region, 'mn ', 'non-junk region is left alone');

    assert.equal(preserveRawRegion(feature({})).properties.region_raw, '');
});

test('countryFromSourcePath reads the leading country segment', () => {
    assert.equal(countryFromSourcePath('us/mn/statewide.geojson'), 'US');
    assert.equal(countryFromSourcePath('statewide.geojson'), null);
});

test('addGeography sets country and ISO 3166-2 region_code', () => {
    const f = addGeography(feature({}), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
    assert.equal(f.properties.region_code, 'US-MN');
});

test('addGeography prefers a country the source conform produced', () => {
    const f = addGeography(feature({ country: 'ca' }), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'CA');
    assert.equal(f.properties.region_code, '', 'boundary is in the US, not CA');
});

test('addGeography ignores a conform country that is not a 2-letter code', () => {
    const f = addGeography(feature({ country: 'United States' }), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
});

test('addGeography falls back to the boundary country when the path has none', () => {
    const f = addGeography(feature({}), 'statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
    assert.equal(f.properties.region_code, 'US-MN');
});

test('addGeography leaves region_code blank when the boundary is in another country', () => {
    const f = addGeography(feature({}), 'ca/on/toronto.geojson', boundaries);
    assert.equal(f.properties.country, 'CA');
    assert.equal(f.properties.region_code, '');
});

test('addGeography leaves region_code blank outside every boundary', () => {
    const f = addGeography(feature({}, [10, 10]), 'us/mn/statewide.geojson', boundaries);
    assert.equal(f.properties.country, 'US');
    assert.equal(f.properties.region_code, '');
});

test('buildShardFeatures replaces a source-path region and records the raw value', () => {
    const core = new Map([['us/mn/acog-counties.geojson', [feature({ number: '1', street: 'Main St', region: 'us/mn/acog-counties' })]]]);
    const [out] = buildShardFeatures(core, new Map(), boundaries);

    assert.equal(out.properties.region, 'Minnesota');
    assert.equal(out.properties.region_raw, 'us/mn/acog-counties');
    assert.equal(out.properties.region_code, 'US-MN');
    assert.equal(out.properties.country, 'US');
    assert.deepEqual(out.properties.oa_backfill, ['region']);
});
