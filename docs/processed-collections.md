# Processed collections

Each collection (`global`, `us-south`, ...) is published twice: a raw zip of every
source file, and a *processed* build that is deduplicated, backfilled and
geographically annotated. The processed build is uploaded as
`collection-<name>-processed.zip` (line-delimited GeoJSON) and
`collection-<name>-processed.parquet` (GeoParquet). The code is in
`task/collect.js` and `task/lib/`.

## Pipeline

1. **Shard.** Features are counted into a 0.01° grid and split into tiles of at
   most `SHARD_FEATURE_BUDGET` features (`lib/tiling.js`). Each feature goes to
   its home tile, and is also copied to neighboring tiles whose buffered bbox
   contains it, so matches across a tile edge are still seen.
2. **Dedupe** (`lib/dedupe.js`). Two records are duplicates when they are in the
   same or an adjacent ~11 m grid cell and have the same normalized number,
   street and unit. Street normalization is lowercase, punctuation removed, and
   common suffixes and directions abbreviated (`Avenue` and `Ave` match).
   Number is lowercased with non-alphanumerics removed. A blank unit only
   matches a blank unit. Records that are the same address but more than ~11 m
   apart are **not** merged.
3. **Pick the survivor.** One record per duplicate group survives: the one with
   a postcode wins, then the most local source (a named city or town file beats
   `countywide`, which beats `statewide`, which beats `nationwide`;
   `lib/priority.js`).
4. **Backfill** (`lib/backfill.js`). Blank fields on the survivor are filled and
   never overwritten:
   - `district`, `city`, `postcode` from the first discarded duplicate that has
     a value.
   - `district` from the district boundary containing the point, if still
     blank. The boundary's *name* is used. City and postcode are never taken
     from boundaries.
5. **Add geography** (`lib/geography.js`). `country` is set and `region` is replaced by its ISO 3166-2 code.
6. **Write.** GeoJSON is zipped as-is. The parquet file is sorted (see below).

## Columns (parquet)

| Column | Type | Meaning |
|---|---|---|
| `hash` | VARCHAR | 16-char hex record hash, assigned by batch-machine's conform step |
| `number`, `street`, `unit`, `city`, `district`, `postcode`, `id` | VARCHAR | As produced by each source's conform; not case- or suffix-normalized |
| `country` | VARCHAR | ISO 3166-1 alpha-2, uppercase. The `country` the source's conform produced if it is a 2-letter code, else the source path (`us/mn/...` → `US`), else the containing region boundary |
| `region` | VARCHAR | ISO 3166-2 code, uppercase (`US-MN`), from the region boundary containing the point, whatever the source put there (spelling variants, county names and source paths are all replaced). Empty if the point is in no boundary, or the boundary is in a different country than `country` |
| `source` | VARCHAR | Source file path without `.geojson`, e.g. `us/mn/hennepin-addresses-county`: the source JSON's path, layer and name joined by hyphens. Maps to one job in the data listing |
| `oa_backfill` | VARCHAR[] | Names of the fields in the table above that were blank and filled by step 4. Null if none |
| `bbox` | STRUCT(xmin, ymin, xmax, ymax) | Point's bounding box (xmin = xmax, ymin = ymax). Has column stats, so it can prune row groups |
| `geometry` | GEOMETRY | Point, CRS84 |

Region boundaries are Natural Earth 10m admin-1 polygons (see
`scripts/generate-boundaries.py`), so `region` can be wrong within a few
hundred meters of a border.

## Row order and pruning

Parquet rows are ordered by `country`, then `region`, then a Hilbert curve
key of the point. A row group therefore covers one place, and the min/max stats
on `country`, `region` and `bbox` let readers skip row groups:

```sql
SELECT * FROM read_parquet('collection-global-processed.parquet')
WHERE country = 'US' AND region = 'US-MN';
```

DuckDB's parquet writer does not add the GeoParquet 1.1 `covering` metadata for
`bbox`, so engines that only look for that will not use it. Filter on
`bbox.xmin` and the other fields directly.
