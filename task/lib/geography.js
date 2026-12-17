import { lookupBoundary } from './boundaries.js';

// A source path such as "us/ok/acog-counties" (or an unexpanded template such
// as "1/$state") that a source's conform wrote into `region` instead of a
// real region. Bilingual names such as "Cataluña/Catalunya" don't match: the
// source-path form is a lowercase 2-letter country, then more path segments.
const SOURCE_PATH_REGION = /^[a-z]{2}\/[a-z0-9_-]+(\/[a-z0-9_-]+)*$/;
const TEMPLATE_REGION = /\$\w+/;
const PLACEHOLDER_REGION = /^(n\/?a|null|none|unknown|-+)$/i;

export function isJunkRegion(value) {
    if (value === undefined || value === null) return false;
    const trimmed = String(value).trim();
    if (!trimmed) return false;
    return SOURCE_PATH_REGION.test(trimmed) || TEMPLATE_REGION.test(trimmed) || PLACEHOLDER_REGION.test(trimmed);
}

/**
 * Remember what the source said for `region` in `region_raw`, and blank the
 * value when it is junk so backfill can fill it from a duplicate or a
 * boundary lookup. Run before dedupe/backfill.
 */
export function preserveRawRegion(feature) {
    const props = feature.properties;
    const raw = props.region === undefined || props.region === null ? '' : String(props.region);

    props.region_raw = raw;
    if (isJunkRegion(raw)) props.region = '';

    return feature;
}

/**
 * ISO 3166-1 alpha-2 country (uppercase) from a source path like
 * "us/mn/statewide.geojson", or null if the path has no country prefix.
 */
export function countryFromSourcePath(sourcePath) {
    const match = /^([a-z]{2})\//i.exec(String(sourcePath || ''));
    return match ? match[1].toUpperCase() : null;
}

/**
 * Set `country` (ISO 3166-1 alpha-2) and `region_code` (ISO 3166-2, e.g.
 * "US-MN") on a feature. Country is the value the source's conform produced,
 * if it is a 2-letter code, then the source path's country prefix, then the
 * containing region boundary. region_code comes from the containing
 * region boundary, and is left blank if that boundary is in a different
 * country than the source claims (a coarse border polygon, not a real
 * match).
 */
export function addGeography(feature, sourcePath, boundaries) {
    const props = feature.properties;
    const [lon, lat] = feature.geometry.coordinates;

    const boundary = lookupBoundary(boundaries, 'region', lon, lat);
    const boundaryCode = boundary && boundary.code ? String(boundary.code).toUpperCase() : null;
    const boundaryCountry = boundaryCode ? boundaryCode.split('-')[0] : null;
    const conformCountry = /^[a-z]{2}$/i.test(String(props.country || '').trim()) ? String(props.country).trim().toUpperCase() : null;
    const pathCountry = countryFromSourcePath(sourcePath);

    const country = conformCountry || pathCountry || boundaryCountry || '';
    props.country = country;
    props.region_code = boundaryCode && boundaryCountry === country ? boundaryCode : '';

    return feature;
}
