import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { geojsonToGeoParquet } from '../lib/parquet.js';

test('geojsonToGeoParquet writes GeoParquet with geo metadata', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parquet-test-'));
    const src = path.join(dir, 'in.geojson');
    const dst = path.join(dir, 'out.parquet');

    const features = [
        { type: 'Feature', properties: { hash: 'a', number: '1', street: 'Main', unit: '', city: 'X', district: '', region: 'US-NY', postcode: '1', id: '', country: 'US', source: 'us/ny/x-addresses-y' }, geometry: { type: 'Point', coordinates: [-74.5, 40.5] } },
        { type: 'Feature', properties: { hash: 'b', number: '2', street: 'Main', unit: '', city: '', district: '', region: 'US-NY', postcode: '', id: '', oa_backfill: ['city'] }, geometry: { type: 'Point', coordinates: [-73.5, 41.5] } }
    ];
    fs.writeFileSync(src, features.map((f) => JSON.stringify(f)).join('\n') + '\n');

    try {
        await geojsonToGeoParquet(src, dst);

        const instance = await DuckDBInstance.create(':memory:');
        const conn = await instance.connect();
        await conn.run('INSTALL spatial; LOAD spatial');

        const rows = (await conn.runAndReadAll(`SELECT hash, region, country, source, oa_backfill, ST_X(geometry) AS x FROM read_parquet('${dst}') ORDER BY hash`)).getRowObjectsJson();
        assert.equal(rows.length, 2, 'two rows');
        assert.equal(rows[0].x, -74.5, 'geometry round-trips');
        assert.deepEqual(rows[1].oa_backfill, ['city'], 'oa_backfill kept');
        assert.equal(rows[0].country, 'US', 'country column');
        assert.equal(rows[0].region, 'US-NY', 'region column');
        assert.equal(rows[0].source, 'us/ny/x-addresses-y', 'source column');
        assert.equal(rows[0].oa_backfill, null, 'oa_backfill null when absent');

        const bbox = (await conn.runAndReadAll(`SELECT bbox.xmin AS xmin, bbox.ymax AS ymax FROM read_parquet('${dst}') ORDER BY hash`)).getRowObjectsJson();
        assert.equal(bbox[0].xmin, -74.5, 'bbox covering column xmin');
        assert.equal(bbox[1].ymax, 41.5, 'bbox covering column ymax');

        const kv = (await conn.runAndReadAll(`SELECT decode(value) AS v FROM parquet_kv_metadata('${dst}') WHERE decode(key) = 'geo'`)).getRowObjectsJson();
        const geo = JSON.parse(kv[0].v);
        assert.equal(geo.primary_column, 'geometry', 'geo metadata primary column');
        assert.equal(geo.columns.geometry.encoding, 'WKB', 'WKB encoding');
        assert.deepEqual(geo.columns.geometry.bbox, [-74.5, 40.5, -73.5, 41.5], 'bbox');

        conn.closeSync();
        instance.closeSync();
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('geojsonToGeoParquet orders rows by country, region, then location', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parquet-sort-test-'));
    const src = path.join(dir, 'in.geojson');
    const dst = path.join(dir, 'out.parquet');

    const mk = (hash, country, region, lon, lat) => ({
        type: 'Feature',
        properties: { hash, number: '1', street: 'A', country, region },
        geometry: { type: 'Point', coordinates: [lon, lat] }
    });
    const features = [
        mk('d', 'US', 'US-NY', -74, 41), mk('c', 'CA', 'CA-ON', -79, 43),
        mk('b', 'US', 'US-MN', -93, 45), mk('a', 'US', 'US-MN', -93.01, 45.01),
        mk('e', 'US', 'US-NY', -74.01, 41.01), mk('f', 'CA', 'CA-ON', -79.01, 43.01)
    ];
    fs.writeFileSync(src, features.map((f) => JSON.stringify(f)).join('\n') + '\n');

    try {
        await geojsonToGeoParquet(src, dst);

        const instance = await DuckDBInstance.create(':memory:');
        const conn = await instance.connect();
        await conn.run('INSTALL spatial; LOAD spatial');

        const rows = (await conn.runAndReadAll(`SELECT country, region FROM read_parquet('${dst}')`)).getRowObjectsJson();
        assert.deepEqual(
            rows.map((r) => `${r.country}/${r.region}`),
            ['CA/CA-ON', 'CA/CA-ON', 'US/US-MN', 'US/US-MN', 'US/US-NY', 'US/US-NY'],
            'rows grouped by country then region'
        );

        conn.closeSync();
        instance.closeSync();
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
