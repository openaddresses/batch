import test from 'node:test';
import assert from 'node:assert/strict';
import CP from 'child_process';

test('ogr2ogr installed', () => {

    const ogr = String(CP.execSync('ogr2ogr --version'));
    assert.ok(ogr.match(/GDAL [0-9]+\.[0-9]+\.[0-9]+/), 'GDAL <version>');
});
