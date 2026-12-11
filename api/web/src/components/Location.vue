<template>
    <div>
        <div class='page-wrapper'>
            <div class='page-header d-print-none'>
                <div class='container-xl'>
                    <div class='row g-2 align-items-center'>
                        <div class='col d-flex'>
                            <TablerBreadCrumb />
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div class='page-body'>
            <div class='container-xl'>
                <div class='row row-cards'>
                    <div class='col-12'>
                        <div class='card'>
                            <TablerLoading v-if='loading' />
                            <template v-else>
                                <div class='card-header'>
                                    <div>
                                        <h3
                                            class='card-title'
                                            v-text='location.name'
                                        />
                                        <div
                                            v-if='location.code'
                                            class='subheader'
                                            v-text='location.code'
                                        />
                                    </div>
                                    <div class='ms-auto d-flex'>
                                        <span
                                            v-for='type in types'
                                            :key='type'
                                            :title='type'
                                        >
                                            <LayerIcon :layer='type' />
                                        </span>
                                    </div>
                                </div>

                                <Coverage
                                    :filter='locid'
                                    :bbox='location.bbox'
                                    :features='{
                                        type: "FeatureCollection",
                                        features: [{
                                            type: "Feature",
                                            properties: {},
                                            geometry: location.geom
                                        }]
                                    }'
                                    @err='$emit("err", $event)'
                                />

                                <div class='card-body'>
                                    <div class='datagrid'>
                                        <div class='datagrid-item'>
                                            <div class='datagrid-title'>
                                                Sources
                                            </div>
                                            <div
                                                class='datagrid-content'
                                                v-text='sources.length'
                                            />
                                        </div>
                                        <div class='datagrid-item'>
                                            <div class='datagrid-title'>
                                                Layers
                                            </div>
                                            <div
                                                class='datagrid-content text-capitalize'
                                                v-text='types.join(", ") || "None"'
                                            />
                                        </div>
                                        <div
                                            v-if='features !== null'
                                            class='datagrid-item'
                                        >
                                            <div class='datagrid-title'>
                                                Features
                                            </div>
                                            <div
                                                class='datagrid-content'
                                                v-text='fmtCount(features)'
                                            />
                                        </div>
                                        <div
                                            v-if='updated'
                                            class='datagrid-item'
                                        >
                                            <div class='datagrid-title'>
                                                Last Updated
                                            </div>
                                            <div
                                                class='datagrid-content'
                                                v-text='fmtDate(updated)'
                                            />
                                        </div>
                                    </div>
                                </div>
                            </template>
                        </div>
                    </div>

                    <template v-if='!loading'>
                        <div
                            v-if='!sources.length'
                            class='col-12'
                        >
                            <div class='card'>
                                <TablerNone
                                    label='No Data'
                                    :create='false'
                                />
                            </div>
                        </div>
                        <div
                            v-for='source in sources'
                            :key='source.source'
                            class='col-12'
                        >
                            <SourceCard
                                :auth='auth'
                                :source='source'
                                @login='$emit("login")'
                                @perk='$emit("perk", $event)'
                            />
                        </div>

                        <div
                            v-if='sources.length'
                            class='col-12 text-center text-muted'
                        >
                            OpenAddresses tracks free &amp; open data for <span v-text='location.name' /> including <span v-text='types.join(", ")' />
                        </div>
                    </template>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import {
    TablerBreadCrumb,
    TablerLoading,
    TablerNone
} from '@tak-ps/vue-tabler';
import Coverage from './util/Coverage.vue';
import LayerIcon from './util/LayerIcon.vue';
import SourceCard from './location/SourceCard.vue';
import { fmtDate } from '../util/date.js';
import { fmtCount } from '../util/format.js';
import { LAYERS } from '../util/health.js';

export default {
    name: 'Location',
    components: {
        Coverage,
        LayerIcon,
        SourceCard,
        TablerBreadCrumb,
        TablerLoading,
        TablerNone
    },
    props: [ 'auth', 'locid' ],
    emits: ['err', 'login', 'perk'],
    data: function() {
        return {
            location: {},
            jobs: [],
            meta: [],
            loading: true
        };
    },
    computed: {
        types: function() {
            const types = new Set(this.jobs.map((job) => job.layer));
            return LAYERS.filter((layer) => types.has(layer));
        },
        // Data layers grouped by source file, joined with the source's provider metadata
        sources: function() {
            const sources = new Map();

            for (const job of this.jobs) {
                const meta = this.meta.find((m) => m.source === job.source) || { layers: [] };

                if (!sources.has(job.source)) {
                    sources.set(job.source, {
                        source: job.source,
                        url: meta.url,
                        coverage: meta.coverage,
                        layers: []
                    });
                }

                sources.get(job.source).layers.push({
                    job,
                    meta: meta.layers.find((l) => l.layer === job.layer && l.name === job.name) || {}
                });
            }

            return Array.from(sources.values());
        },
        features: function() {
            const counts = this.jobs.map((job) => job.count).filter((count) => Number.isInteger(count));
            if (!counts.length) return null;
            return counts.reduce((total, count) => total + count, 0);
        },
        updated: function() {
            return this.jobs.map((job) => job.updated).filter(Boolean).sort().pop();
        }
    },
    watch: {
        locid: async function() {
            await this.refresh();
        }
    },
    mounted: async function() {
        await this.refresh();
    },
    methods: {
        fmtDate,
        fmtCount,
        refresh: async function() {
            this.loading = true;

            try {
                const [location, jobs, meta] = await Promise.all([
                    window.std(`/api/map/${this.locid}`),
                    window.std(`/api/data?map=${this.locid}`),
                    // Provider metadata is supplementary - the page still renders the data layers without it
                    window.std(`/api/map/${this.locid}/source`).catch(() => [])
                ]);

                this.location = location || {};
                this.jobs = jobs;
                this.meta = meta;
            } catch (err) {
                this.$emit('err', err);
            }

            this.loading = false;
        }
    },
}
</script>
