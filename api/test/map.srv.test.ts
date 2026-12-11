import test from 'node:test';
import assert from 'assert';
import Flight from './flight.js';
import { sql } from 'drizzle-orm';

const flight = new Flight();

flight.init();
flight.takeoff();

test('Populate Map', async () => {
    try {
        await flight.config.pool.execute(sql`
            INSERT INTO map (
                name,
                code,
                geom
            ) VALUES (
                'United States',
                'us',
                ST_GeomFromGeoJSON('{ "type": "Polygon", "coordinates": [ [ [ -110.0390625, 34.30714385628804 ], [ -94.21875, 34.30714385628804 ], [ -94.21875, 46.07323062540835 ], [ -110.0390625, 46.07323062540835 ], [ -110.0390625, 34.30714385628804 ] ] ] }')
            );
        `);

        await flight.config.pool.execute(sql`
            INSERT INTO map (
                name,
                code,
                geom
            ) VALUES (
                'Canada',
                'ca',
                ST_GeomFromGeoJSON('{ "type": "Polygon", "coordinates": [ [ [ -128.32031249999997, 53.9560855309879 ], [ -100.8984375, 53.9560855309879 ], [ -100.8984375, 63.074865690586634 ], [ -128.32031249999997, 63.074865690586634 ], [ -128.32031249999997, 53.9560855309879 ] ] ] }')
            );
        `);
    } catch (err) {
        assert.ifError(err);
    }
});

test('GET: api/map/features', async () => {
    try {
        const res = await flight.fetch('/api/map/features', {
            method: 'GET',
        }, {
            verify: false,
            json: false,
        });

        assert.equal(res.body.split('\n').length, 3);
    } catch (err) {
        assert.ifError(err, 'no error');
    }
});

test('GET: api/map/1/source - no data', async () => {
    try {
        const res = await flight.fetch('/api/map/1/source', {
            method: 'GET',
        }, true);

        assert.deepEqual(res.body, []);
    } catch (err) {
        assert.ifError(err, 'no error');
    }
});

test('Populate Data', async () => {
    try {
        const source = 'data:application/json,' + encodeURIComponent(JSON.stringify({
            schema: 2,
            coverage: { country: 'us' },
            layers: {
                addresses: [{
                    name: 'country',
                    data: 'https://example.com/arcgis/rest/services/Addresses/MapServer/0',
                    protocol: 'ESRI',
                    website: 'https://example.com/gis',
                    contact: { name: 'Jane Doe', email: 'gis@example.com' },
                    license: { 'text': 'Public Domain', 'attribution': true, 'attribution name': 'Example GIS' },
                    conform: { format: 'geojson', number: 'NUM', street: 'STREET' },
                }],
            },
        }));

        const output = JSON.stringify({ cache: false, output: true, preview: false, validated: false });

        await flight.config.pool.execute(sql`
            INSERT INTO job (id, map, source, source_name, layer, name, status, count, output)
                VALUES
                    (1, 1, ${source}, 'us/countrywide', 'addresses', 'country', 'Success', 10, ${output}::TEXT::JSONB),
                    (2, 1, ${source}, 'us/countrywide', 'parcels', 'country', 'Success', 20, ${output}::TEXT::JSONB),
                    (3, 2, ${source}, 'ca/countrywide', 'addresses', 'country', 'Success', 30, ${output}::TEXT::JSONB)
        `);

        await flight.config.pool.execute(sql`
            INSERT INTO results (source, layer, name, job, updated)
                VALUES
                    ('us/countrywide', 'addresses', 'country', 1, NOW()),
                    ('us/countrywide', 'parcels', 'country', 2, NOW()),
                    ('ca/countrywide', 'addresses', 'country', 3, NOW())
        `);
    } catch (err) {
        assert.ifError(err);
    }
});

test('GET: api/map/1/source', async () => {
    try {
        const res = await flight.fetch('/api/map/1/source', {
            method: 'GET',
        }, true);

        assert.equal(res.body.length, 1);
        assert.equal(res.body[0].source, 'us/countrywide');
        assert.ok(res.body[0].url.startsWith('data:application/json,'));
        assert.deepEqual(res.body[0].coverage, { country: 'us' });
        assert.deepEqual(res.body[0].layers, [{
            layer: 'addresses',
            name: 'country',
            data: 'https://example.com/arcgis/rest/services/Addresses/MapServer/0',
            protocol: 'ESRI',
            website: 'https://example.com/gis',
            attribution: 'Example GIS',
            contact: { name: 'Jane Doe', email: 'gis@example.com' },
            license: { text: 'Public Domain', attribution: true },
        }, {
            layer: 'parcels',
            name: 'country',
        }]);
    } catch (err) {
        assert.ifError(err, 'no error');
    }
});

test('GET: api/data?map=1 - count', async () => {
    try {
        const res = await flight.fetch('/api/data?map=1', {
            method: 'GET',
        }, true);

        assert.deepEqual(res.body.map((d: { count: number }) => d.count), [10, 20]);
    } catch (err) {
        assert.ifError(err, 'no error');
    }
});

flight.landing();
