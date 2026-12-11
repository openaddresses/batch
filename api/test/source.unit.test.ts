import test from 'node:test';
import assert from 'assert';
import Source from '../lib/source.js';

test('Source.summarize - license object, contact & coverage', () => {
    assert.deepEqual(Source.summarize({
        schema: 2,
        coverage: {
            'US Census': { geoid: '42067', name: 'Juniata County', state: 'Pennsylvania' },
            'country': 'us',
            'state': 'pa',
            'county': 'Juniata',
            'geometry': { type: 'Point', coordinates: [0, 0] },
        },
        layers: {
            addresses: [{
                name: 'county',
                data: 'https://example.com/arcgis/rest/services/Addresses/MapServer/0',
                protocol: 'ESRI',
                website: 'https://example.com/gis',
                year: 2024,
                note: 'Updated nightly',
                contact: {
                    name: 'Jane Doe',
                    title: 'Director',
                    phone: '555-555-5555',
                    email: 'gis@example.com',
                    address: '1 N Main St',
                    extra: 'ignored',
                },
                license: {
                    'url': 'https://example.com/license',
                    'text': 'Public Domain',
                    'attribution': true,
                    'attribution name': 'Juniata County GIS',
                    'share-alike': false,
                },
                conform: { format: 'geojson', number: 'NUM', street: 'STREET' },
            }],
        },
    }), {
        coverage: { country: 'us', state: 'pa', county: 'Juniata', geoid: '42067' },
        layers: [{
            layer: 'addresses',
            name: 'county',
            data: 'https://example.com/arcgis/rest/services/Addresses/MapServer/0',
            protocol: 'ESRI',
            website: 'https://example.com/gis',
            attribution: 'Juniata County GIS',
            year: '2024',
            note: 'Updated nightly',
            contact: {
                name: 'Jane Doe',
                title: 'Director',
                phone: '555-555-5555',
                email: 'gis@example.com',
                address: '1 N Main St',
            },
            license: {
                text: 'Public Domain',
                url: 'https://example.com/license',
                attribution: true,
                share_alike: false,
            },
        }],
    });
});

test('Source.summarize - polymorphic fields', () => {
    const res = Source.summarize({
        coverage: { country: 'us' },
        layers: {
            parcels: [{
                name: 'legacy',
                data: 'https://example.com/a.zip',
                protocol: 'http',
                attribution: 'Layer Attribution',
                license: { attribution: 'License Attribution' },
                note: { description: 'Object note', examples: ['1 Main St'] },
                email: 'layer@example.com',
            }, {
                name: 'string-url',
                data: 'https://example.com/b.zip',
                protocol: 'http',
                attribution: 'Layer Attribution',
                license: 'https://example.com/terms',
            }, {
                name: 'string-text',
                license: 'CC0',
            }, {
                name: 'unknown',
                license: 'Unknown',
            }],
            buildings: 'invalid',
        },
    });

    assert.deepEqual(res.layers, [{
        layer: 'parcels',
        name: 'legacy',
        data: 'https://example.com/a.zip',
        protocol: 'http',
        attribution: 'License Attribution',
        note: 'Object note',
        contact: { email: 'layer@example.com' },
    }, {
        layer: 'parcels',
        name: 'string-url',
        data: 'https://example.com/b.zip',
        protocol: 'http',
        attribution: 'Layer Attribution',
        license: { url: 'https://example.com/terms' },
    }, {
        layer: 'parcels',
        name: 'string-text',
        license: { text: 'CC0' },
    }, {
        layer: 'parcels',
        name: 'unknown',
    }]);
});

test('Source.summarize - empty source', () => {
    assert.deepEqual(Source.summarize({}), { coverage: {}, layers: [] });
});
