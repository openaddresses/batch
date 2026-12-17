import { lookupBoundary } from './boundaries.js';

/**
 * ISO 3166-1 alpha-2 country (uppercase) from a source path like
 * "us/mn/statewide.geojson", or null if the path has no country prefix.
 */
export function countryFromSourcePath(sourcePath) {
    const match = /^([a-z]{2})\//i.exec(String(sourcePath || ''));
    return match ? match[1].toUpperCase() : null;
}

/**
 * Set `country` (ISO 3166-1 alpha-2) and replace `region` with its ISO
 * 3166-2 code (e.g. "US-MN") on a feature. Country is the value the source's conform produced,
 * if it is a 2-letter code, then the source path's country prefix, then the
 * containing region boundary. region comes from the containing
 * region boundary, whatever the source said (sources put county names, source
 * paths and spelling variants there), and is left blank if that boundary is in a different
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
    props.region = boundaryCode && boundaryCountry === country ? boundaryCode : '';

    return feature;
}

/**
 * The source file's path without its extension, e.g.
 * "us/mn/hennepin-addresses-county" for us/mn/hennepin.json's addresses/county
 * layer. Identifies exactly one job in the data listing.
 */
export function sourceFromPath(sourcePath) {
    return String(sourcePath || '').replace(/\.geojson$/i, '');
}
