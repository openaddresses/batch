import Err from '@openaddresses/batch-error';
import Map from '../lib/models/Map.js';
import Cacher from '../lib/cacher.js';
import { Type } from '@sinclair/typebox';
import Schema from '@openaddresses/batch-schema';
import type Config from '../lib/config.js';
import Source from '../lib/source.js';
import { MapSourcesResponse } from '../lib/types.js';
import type { MapSourcesResponseType } from '../lib/types.js';

export default async function router(schema: Schema, config: Config) {
    await schema.get('/map', {
        name: 'Coverage TileJSON',
        group: 'Map',
        description: 'Data required for map initialization',
    }, (req, res) => {
        return res.json(Map.map());
    });

    await schema.get('/map/features', {
        name: 'All Features',
        group: 'Map',
        description: 'Return all map objects in Line Delimited GeoJSON',
    }, async (req, res) => {
        config.models.Map.feature_stream().pipe(res);
    });

    await schema.get('/map/:mapid', {
        name: 'Map Feature',
        group: 'Map',
        description: 'Get a single Map Object',
        params: Type.Object({
            mapid: Type.Integer(),
        }),
    }, async (req, res) => {
        return res.json(await config.models.Map.from_id(req.params.mapid));
    });

    await schema.get('/map/:mapid/source', {
        name: 'Map Sources',
        group: 'Map',
        description: 'Return publisher, contact & license metadata from the source JSON of every data layer matched to a Map Object',
        params: Type.Object({
            mapid: Type.Integer(),
        }),
        res: MapSourcesResponse,
    }, async (req, res) => {
        try {
            const sources: MapSourcesResponseType = [];

            for (const row of await config.models.Map.sources(req.params.mapid)) {
                let source = sources.find(s => s.source === row.source);

                let file;
                try {
                    file = await Source.from(config.cacher, row.url);
                } catch (err) {
                    console.error(err);
                }

                if (!source) {
                    source = { source: row.source, url: row.url, coverage: file ? file.coverage : {}, layers: [] };
                    sources.push(source);
                }

                source.layers.push(
                    (file && file.layers.find(l => l.layer === row.layer && l.name === row.name))
                    || { layer: row.layer, name: row.name },
                );
            }

            return res.json(sources);
        } catch (err) {
            return Err.respond(err, res);
        }
    });

    await schema.get('/map/:z/:x/:y.mvt', {
        name: 'Coverage MVT',
        group: 'Map',
        description: 'Retreive coverage MVT',
        params: Type.Object({
            z: Type.Integer(),
            x: Type.Integer(),
            y: Type.Integer(),
        }),
    }, async (req, res) => {
        try {
            const encodings = String(req.headers['accept-encoding']).split(',').map(e => e.trim());
            if (!encodings.includes('gzip')) throw new Err(400, null, 'Accept-Encoding must include gzip');

            const tile = await config.cacher.get(Cacher.Miss(req.query, `tile-border-${req.params.z}-${req.params.x}-${req.params.y}`), async () => {
                return await config.models.Map.tile(req.params.z, req.params.x, req.params.y);
            }, false);

            res.writeHead(200, {
                'Content-Type': 'application/vnd.mapbox-vector-tile',
                'Content-Encoding': 'gzip',
                'cache-control': 'public, max-age=3600, no-transform',
            });
            res.end(tile);
        } catch (err) {
            return Err.respond(err, res);
        }
    });
}
