import test from 'node:test';
import assert from 'node:assert/strict';
import { backfillFeature } from '../lib/backfill.js';

function feature(props, coords = [-122, 38]) {
    return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } };
}

const EMPTY_BOUNDARIES = { region: [], district: [] };

test('backfillFeature fills a blank field from a discarded duplicate', () => {
    const survivor = feature({ number: '1', street: 'Main St', region: '', postcode: '' });
    const discarded = [feature({ number: '1', street: 'Main St', region: 'CA', postcode: '94601' })];

    const result = backfillFeature(survivor, discarded, EMPTY_BOUNDARIES);

    assert.equal(result.properties.region, 'CA');
    assert.equal(result.properties.postcode, '94601');
    assert.deepEqual(result.properties.oa_backfill.sort(), ['postcode', 'region']);
});

test('backfillFeature never overwrites a field the survivor already has', () => {
    const survivor = feature({ number: '1', street: 'Main St', region: 'NY' });
    const discarded = [feature({ number: '1', street: 'Main St', region: 'CA' })];

    const result = backfillFeature(survivor, discarded, EMPTY_BOUNDARIES);

    assert.equal(result.properties.region, 'NY', 'existing value is preserved');
    assert.equal(result.properties.oa_backfill, undefined, 'no backfill occurred, so no flag is added');
});

test('backfillFeature falls back to boundary lookup for region/district only', () => {
    const square = {
        type: 'Polygon',
        coordinates: [[[-123, 37], [-121, 37], [-121, 39], [-123, 39], [-123, 37]]]
    };
    const boundaries = {
        region: [{ code: 'us-ca', name: 'California', bbox: [-123, 37, -121, 39], geometry: square }],
        district: []
    };

    const survivor = feature({ number: '1', street: 'Main St', region: '', district: '', postcode: '' }, [-122, 38]);

    const result = backfillFeature(survivor, [], boundaries);

    assert.equal(result.properties.region, 'California', 'region filled from boundary lookup');
    assert.equal(result.properties.district, '', 'district stays blank - no district boundary was loaded');
    assert.equal(result.properties.postcode, '', 'postcode is never filled from a boundary lookup');
    assert.deepEqual(result.properties.oa_backfill, ['region']);
});

test('backfillFeature prefers a discarded duplicate value over a boundary lookup', () => {
    const square = {
        type: 'Polygon',
        coordinates: [[[-123, 37], [-121, 37], [-121, 39], [-123, 39], [-123, 37]]]
    };
    const boundaries = {
        region: [{ code: 'us-ca', name: 'California', bbox: [-123, 37, -121, 39], geometry: square }],
        district: []
    };

    const survivor = feature({ number: '1', street: 'Main St', region: '' }, [-122, 38]);
    const discarded = [feature({ number: '1', street: 'Main St', region: 'Calif.' })];

    const result = backfillFeature(survivor, discarded, boundaries);

    assert.equal(result.properties.region, 'Calif.', 'duplicate value wins over boundary lookup');
});
