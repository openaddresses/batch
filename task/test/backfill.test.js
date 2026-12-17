import test from 'node:test';
import assert from 'node:assert/strict';
import { backfillFeature } from '../lib/backfill.js';

function feature(props, coords = [-122, 38]) {
    return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } };
}

const EMPTY_BOUNDARIES = { region: [], district: [] };

test('backfillFeature fills a blank field from a discarded duplicate', () => {
    const survivor = feature({ number: '1', street: 'Main St', city: '', postcode: '' });
    const discarded = [feature({ number: '1', street: 'Main St', city: 'Oakland', postcode: '94601' })];

    const result = backfillFeature(survivor, discarded, EMPTY_BOUNDARIES);

    assert.equal(result.properties.city, 'Oakland');
    assert.equal(result.properties.postcode, '94601');
    assert.deepEqual(result.properties.oa_backfill.sort(), ['city', 'postcode']);
});

test('backfillFeature never overwrites a field the survivor already has', () => {
    const survivor = feature({ number: '1', street: 'Main St', city: 'Albany' });
    const discarded = [feature({ number: '1', street: 'Main St', city: 'Troy' })];

    const result = backfillFeature(survivor, discarded, EMPTY_BOUNDARIES);

    assert.equal(result.properties.city, 'Albany', 'existing value is preserved');
    assert.equal(result.properties.oa_backfill, undefined, 'no backfill occurred, so no flag is added');
});

test('backfillFeature falls back to boundary lookup for district only', () => {
    const square = {
        type: 'Polygon',
        coordinates: [[[-123, 37], [-121, 37], [-121, 39], [-123, 39], [-123, 37]]]
    };
    const boundaries = {
        region: [],
        district: [{ code: 'us-06001', name: 'Alameda County', bbox: [-123, 37, -121, 39], geometry: square }]
    };

    const survivor = feature({ number: '1', street: 'Main St', district: '', postcode: '' }, [-122, 38]);

    const result = backfillFeature(survivor, [], boundaries);

    assert.equal(result.properties.district, 'Alameda County', 'district filled from boundary lookup');
    assert.equal(result.properties.postcode, '', 'postcode is never filled from a boundary lookup');
    assert.deepEqual(result.properties.oa_backfill, ['district']);
});

test('backfillFeature prefers a discarded duplicate value over a boundary lookup', () => {
    const square = {
        type: 'Polygon',
        coordinates: [[[-123, 37], [-121, 37], [-121, 39], [-123, 39], [-123, 37]]]
    };
    const boundaries = {
        region: [],
        district: [{ code: 'us-06001', name: 'Alameda County', bbox: [-123, 37, -121, 39], geometry: square }]
    };

    const survivor = feature({ number: '1', street: 'Main St', district: '' }, [-122, 38]);
    const discarded = [feature({ number: '1', street: 'Main St', district: 'Alameda' })];

    const result = backfillFeature(survivor, discarded, boundaries);

    assert.equal(result.properties.district, 'Alameda', 'duplicate value wins over boundary lookup');
});
