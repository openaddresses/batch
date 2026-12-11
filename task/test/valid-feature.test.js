import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidFeature } from '../lib/valid-feature.js';

function feature(props, coords) {
    return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } };
}

test('isValidFeature accepts a well-formed Point feature', () => {
    assert.ok(isValidFeature(feature({ number: '1' }, [-122, 38])));
});

test('isValidFeature rejects missing/invalid geometry or properties', () => {
    assert.ok(!isValidFeature(null), 'null feature');
    assert.ok(!isValidFeature({ type: 'Feature', properties: { number: '2' }, geometry: null }), 'null geometry');
    assert.ok(!isValidFeature({ type: 'Feature', properties: { number: '3' } }), 'missing geometry');
    assert.ok(!isValidFeature({ type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [1, 1] } }), 'null properties');
    assert.ok(!isValidFeature({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [] } }), 'non-Point geometry');
    assert.ok(!isValidFeature({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [1] } }), 'coordinates missing an axis');
});
