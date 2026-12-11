import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNumber, normalizeStreet } from '../lib/normalize.js';

test('normalizeNumber', () => {
    assert.equal(normalizeNumber('123'), '123');
    assert.equal(normalizeNumber('123-A'), '123a');
    assert.equal(normalizeNumber(''), '');
    assert.equal(normalizeNumber(null), '');
    assert.equal(normalizeNumber(undefined), '');
});

test('normalizeStreet', () => {
    assert.equal(normalizeStreet('Main Street'), 'main st');
    assert.equal(normalizeStreet('MAIN ST.'), 'main st');
    assert.equal(normalizeStreet('North Main Avenue'), 'n main ave');
    assert.equal(normalizeStreet('  Elm  Blvd  '), 'elm blvd');
    assert.equal(normalizeStreet(''), '');
    assert.equal(normalizeStreet(null), '');
});
