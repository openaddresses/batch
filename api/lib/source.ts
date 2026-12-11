import JobModel from './models/Job.js';
import type Cacher from './cacher.js';
import type { MapSourceLayerType, MapSourceCoverageType } from './types.js';

export interface SourceFile {
    coverage: MapSourceCoverageType;
    layers: MapSourceLayerType[];
}

const COVERAGE_KEYS = ['country', 'state', 'province', 'region', 'county', 'city', 'town', 'place'] as const;
const CONTACT_KEYS = ['name', 'title', 'phone', 'email', 'address'] as const;

function str(value: unknown): string | undefined {
    if (typeof value === 'number') return String(value);
    if (typeof value !== 'string' || !value.trim()) return undefined;
    return value.trim();
}

function bool(value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : undefined;
}

function obj(value: unknown): Record<string, unknown> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    return value as Record<string, unknown>;
}

/** Drop undefined values, returning undefined if nothing is left */
function compact<T extends Record<string, unknown>>(value: T): T | undefined {
    const res: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
        if (v !== undefined) res[k] = v;
    }

    return Object.keys(res).length ? res as T : undefined;
}

/**
 * @class
 */
export default class Source {
    /**
     * Return the descriptive metadata of a source file, cached by URL
     * as live sources are pinned to a commit SHA
     */
    static async from(cacher: Cacher, url: string): Promise<SourceFile> {
        return await cacher.get(`source-meta-${url}`, async () => {
            return Source.summarize(await JobModel.raw({ source: url }));
        });
    }

    /**
     * Reduce a raw source JSON to the fields that describe the data provider,
     * normalizing the polymorphic fields & discarding the conform
     */
    static summarize(raw: Record<string, unknown>): SourceFile {
        const layers: MapSourceLayerType[] = [];

        for (const [layer, entries] of Object.entries(obj(raw.layers) || {})) {
            if (!Array.isArray(entries)) continue;

            for (const entry of entries) {
                const parsed = obj(entry);
                const name = parsed && str(parsed.name);
                if (!parsed || !name) continue;

                layers.push(Source.layer(layer, name, parsed));
            }
        }

        return {
            coverage: Source.coverage(obj(raw.coverage) || {}),
            layers,
        };
    }

    static coverage(coverage: Record<string, unknown>): MapSourceCoverageType {
        const res: Record<string, string> = {};

        for (const key of COVERAGE_KEYS) {
            const value = str(coverage[key]);
            if (value) res[key] = value;
        }

        const geoid = str(obj(coverage['US Census'])?.geoid);
        if (geoid) res.geoid = geoid;

        return res;
    }

    static layer(layer: string, name: string, entry: Record<string, unknown>): MapSourceLayerType {
        const license = obj(entry.license);

        const contact = compact({
            ...Object.fromEntries(CONTACT_KEYS.map(key => [key, str(obj(entry.contact)?.[key])])),
            email: str(obj(entry.contact)?.email) || str(entry.email),
        });

        let parsedLicense: MapSourceLayerType['license'];
        if (license) {
            parsedLicense = compact({
                text: str(license.text),
                url: str(license.url),
                attribution: bool(license.attribution),
                share_alike: bool(license['share-alike']) ?? bool(license['share alike']),
                presumed: bool(license.presumed),
                remarks: str(license.remarks) || str(license.note),
            });
        } else {
            const text = str(entry.license);
            if (text && /^https?:\/\//.test(text)) {
                parsedLicense = { url: text };
            } else if (text && text.toLowerCase() !== 'unknown') {
                parsedLicense = { text };
            }
        }

        const attribution = (license && (
            str(license['attribution name'])
            || (typeof license.attribution === 'string' ? str(license.attribution) : undefined)
        )) || str(entry.attribution);

        return compact({
            layer,
            name,
            data: str(entry.data),
            protocol: str(entry.protocol),
            website: str(entry.website),
            attribution,
            language: str(entry.language),
            year: str(entry.year),
            frequency: str(entry.frequency),
            note: str(entry.note) || str(obj(entry.note)?.description),
            contact,
            license: parsedLicense,
        }) as MapSourceLayerType;
    }
}
