import { DuckDBInstance } from '@duckdb/node-api';

// Explicit output columns. Features are read as raw JSON objects
// (read_ndjson_objects) and picked apart per field: read_json would sample
// the file to infer a schema, a typed STRUCT nulls out the whole row when a
// key is missing (oa_backfill is only present on backfilled records), and
// read_json special-cases .geojson files once the spatial extension loads.
const COLUMNS = [
    'hash', 'number', 'street', 'unit', 'city', 'district', 'region', 'postcode', 'id',
    'country', 'source'
];

// Bounds DuckDB's working memory. The conversion streams, but the sort by
// country/region/location does not fit in 2GB: a 20M-row input ran out of
// memory there, and 3GB+ succeeds by spilling to tempDir. Process memory
// stays near this limit plus ~2GB regardless of row count; temp disk grows at
// roughly 0.2GB per million rows.
const MEMORY_LIMIT = '4GB';

function quote(value) {
    return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Convert a line-delimited GeoJSON file of Point features (the processed
 * collection output) to a GeoParquet 1.0 file with WKB geometry. GDAL's
 * readers hold the whole file in memory (~15GB per 1.4GB of input), so this
 * uses DuckDB's streaming JSON reader and spatial extension instead - the
 * latter writes the GeoParquet `geo` metadata (bbox, geometry types, CRS).
 */
export async function geojsonToGeoParquet(geojsonPath, parquetPath, { tempDir } = {}) {
    const instance = await DuckDBInstance.create(':memory:');
    const conn = await instance.connect();

    try {
        await conn.run(`SET memory_limit = '${MEMORY_LIMIT}'`);
        if (tempDir) await conn.run(`SET temp_directory = ${quote(tempDir)}`);
        await conn.run('INSTALL spatial');
        await conn.run('LOAD spatial');

        const select = [
            // json_extract_string tolerates a feature missing a key (a typed
            // STRUCT would null out the whole row, and oa_backfill is only
            // present on backfilled records).
            ...COLUMNS.map((c) => `json_extract_string(json, '$.properties.${c}') AS ${c}`),
            "json_extract(json, '$.properties.oa_backfill')::VARCHAR[] AS oa_backfill",
            "ST_GeomFromGeoJSON(json_extract(json, '$.geometry')) AS geometry"
        ].join(', ');

        // Rows are ordered by country, then region, then a Hilbert curve key,
        // so each row group covers one place and its min/max column stats
        // (country, region, bbox) let a reader skip row groups. DuckDB
        // spills the sort to tempDir when it exceeds MEMORY_LIMIT.
        const hilbert = 'ST_Hilbert(ST_X(geometry), ST_Y(geometry), {min_x: -180.0, min_y: -90.0, max_x: 180.0, max_y: 90.0}::BOX_2D)';

        await conn.run(`
            COPY (
                SELECT * EXCLUDE (hilbert_key) FROM (
                    SELECT *,
                        {xmin: ST_X(geometry), ymin: ST_Y(geometry), xmax: ST_X(geometry), ymax: ST_Y(geometry)} AS bbox,
                        ${hilbert} AS hilbert_key
                    FROM (
                        SELECT ${select}
                        FROM read_ndjson_objects(${quote(geojsonPath)})
                    )
                )
                ORDER BY country NULLS LAST, region NULLS LAST, hilbert_key
            ) TO ${quote(parquetPath)} (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)
        `);
    } finally {
        conn.closeSync();
        instance.closeSync();
    }
}
