import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { convert } from '../export.js';

const source = fileURLToPath(new URL('./fixtures/addresses.geojson', import.meta.url));

function workspace() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'export-test-'));
    fs.mkdirSync(path.resolve(tmp, 'export'));
    return tmp;
}

function entries(zip) {
    return execFileSync('unzip', ['-Z1', zip]).toString().trim().split('\n').sort();
}

test('convert - csv', async () => {
    const tmp = workspace();

    const zip = await convert(tmp, source, { format: 'csv' }, { source_name: 'us/dc/statewide', layer: 'addresses' });

    assert.equal(zip, path.resolve(tmp, 'export.zip'));
    assert.deepEqual(entries(zip), ['export.csv']);

    const header = fs.readFileSync(path.resolve(tmp, 'export', 'export.csv'), 'utf8').split('\n')[0];
    assert.ok(header.startsWith('X,Y,'), 'addresses are exported with X/Y columns');

    fs.rmSync(tmp, { recursive: true });
});

test('convert - shapefile', async () => {
    const tmp = workspace();

    const zip = await convert(tmp, source, { format: 'shapefile' }, { source_name: 'us/co/larimer', layer: 'addresses' });

    const files = entries(zip);
    for (const ext of ['shp', 'shx', 'dbf', 'prj']) {
        assert.ok(files.includes(`export.${ext}`), `export.${ext} in archive`);
    }

    fs.rmSync(tmp, { recursive: true });
});

test('convert - unsupported format', async () => {
    await assert.rejects(
        convert(os.tmpdir(), source, { format: 'kml' }, { source_name: 'us/co/larimer', layer: 'addresses' }),
        /Unsupported export format: kml/
    );
});
