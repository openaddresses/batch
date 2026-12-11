<template>
    <div class='card'>
        <div class='card-header'>
            <IconBuildingBank
                :size='32'
                stroke='1'
                class='me-2 flex-shrink-0'
            />
            <div>
                <h3
                    class='card-title'
                    v-text='shared.attribution || source.source'
                />
                <div
                    class='subheader'
                    v-text='[shared.attribution ? source.source : null, coverage].filter(Boolean).join(" · ")'
                />
            </div>

            <div class='ms-auto btn-list'>
                <TablerIconButton
                    v-if='isWebUrl(shared.website)'
                    title='Visit publisher website'
                    @click='external(shared.website)'
                >
                    <IconWorld
                        :size='32'
                        stroke='1'
                    />
                </TablerIconButton>
                <TablerIconButton
                    v-if='github'
                    title='View source definition on GitHub'
                    @click='external(github)'
                >
                    <IconBrandGithub
                        :size='32'
                        stroke='1'
                    />
                </TablerIconButton>
            </div>
        </div>

        <div
            v-if='Object.keys(facts).length'
            class='card-body'
        >
            <SourceFacts :facts='facts' />
        </div>

        <div class='list-group list-group-flush'>
            <div
                v-for='layer in layers'
                :key='layer.job.id'
                class='list-group-item'
            >
                <div class='row align-items-center g-2'>
                    <div class='col-auto'>
                        <LayerIcon :layer='layer.job.layer' />
                    </div>
                    <div class='col text-truncate'>
                        <a
                            class='cursor-pointer text-reset fw-bold text-capitalize'
                            @click='$router.push(`/job/${layer.job.job}`)'
                            v-text='layer.job.layer'
                        />
                        <span
                            class='text-muted ms-1'
                            v-text='layer.job.name'
                        />
                        <div class='text-muted small text-truncate'>
                            <template v-if='layer.job.count !== null && layer.job.count !== undefined'>
                                <span v-text='fmtCount(layer.job.count)' /> features &middot;
                            </template>
                            <span v-text='fmtSize(layer.job.size)' />
                            <template v-if='layer.job.updated'>
                                &middot; Updated <span v-text='fmtDate(layer.job.updated)' />
                            </template>
                        </div>
                    </div>
                    <div
                        v-if='layer.meta.data'
                        class='col-12 col-md-auto order-last order-md-0 text-truncate'
                    >
                        <span
                            v-if='layer.meta.protocol'
                            class='badge bg-secondary-lt me-1'
                            v-text='protocol(layer.meta.protocol)'
                        />
                        <a
                            v-if='isWebUrl(layer.meta.data)'
                            :href='layer.meta.data'
                            :title='layer.meta.data'
                            target='_blank'
                            rel='noopener noreferrer'
                            v-text='urlHost(layer.meta.data)'
                        />
                        <span
                            v-else
                            :title='layer.meta.data'
                            v-text='urlHost(layer.meta.data)'
                        />
                    </div>
                    <div class='col-auto'>
                        <div class='btn-list flex-nowrap'>
                            <Download
                                :auth='auth'
                                :job='layer.job'
                                @login='$emit("login")'
                                @perk='$emit("perk", $event)'
                            />
                            <TablerDropdown v-if='auth && auth.access === "admin"'>
                                <slot>
                                    <TablerIconButton title='Admin settings'>
                                        <IconSettings
                                            :size='32'
                                            stroke='1'
                                        />
                                    </TablerIconButton>
                                </slot>
                                <template #dropdown>
                                    <TablerToggle
                                        v-model='layer.job.fabric'
                                        label='Fabric'
                                        @change='updateData(layer.job)'
                                    />
                                </template>
                            </TablerDropdown>
                            <TablerIconButton
                                title='View history'
                                @click.stop.prevent='$router.push(`/data/${layer.job.id}/history`)'
                            >
                                <IconHistory
                                    :size='32'
                                    stroke='1'
                                />
                            </TablerIconButton>
                        </div>
                    </div>
                </div>

                <SourceFacts
                    v-if='Object.keys(layer.facts).length'
                    class='mt-3'
                    :facts='layer.facts'
                />
            </div>
        </div>
    </div>
</template>

<script>
import {
    IconBrandGithub,
    IconBuildingBank,
    IconHistory,
    IconSettings,
    IconWorld
} from '@tabler/icons-vue';
import {
    TablerDropdown,
    TablerIconButton,
    TablerToggle
} from '@tak-ps/vue-tabler';
import Download from '../util/Download.vue';
import LayerIcon from '../util/LayerIcon.vue';
import SourceFacts from './SourceFacts.vue';
import { fmtDate } from '../../util/date.js';
import { fmtCount, fmtSize, isWebUrl, urlHost } from '../../util/format.js';

const FACTS = ['attribution', 'website', 'contact', 'license', 'frequency', 'year', 'language', 'note'];

export default {
    name: 'SourceCard',
    components: {
        Download,
        LayerIcon,
        SourceFacts,
        TablerDropdown,
        TablerIconButton,
        TablerToggle,
        IconBrandGithub,
        IconBuildingBank,
        IconHistory,
        IconSettings,
        IconWorld
    },
    props: {
        auth: {
            type: Object
        },
        source: {
            type: Object,
            required: true
        }
    },
    emits: ['login', 'perk'],
    computed: {
        // Facts that every layer defining them agrees on are shown once for the source
        shared: function() {
            const shared = {};

            for (const key of FACTS) {
                const values = this.source.layers
                    .map((layer) => layer.meta[key])
                    .filter((value) => value !== undefined);

                if (values.length && values.every((value) => JSON.stringify(value) === JSON.stringify(values[0]))) {
                    shared[key] = values[0];
                }
            }

            return shared;
        },
        // The shared publisher is already the card title
        facts: function() {
            const facts = { ...this.shared };
            delete facts.attribution;
            return facts;
        },
        layers: function() {
            return this.source.layers.map((layer) => {
                const facts = {};
                for (const key of FACTS) {
                    if (layer.meta[key] !== undefined && this.shared[key] === undefined) {
                        facts[key] = layer.meta[key];
                    }
                }

                return { ...layer, facts };
            });
        },
        coverage: function() {
            const c = this.source.coverage || {};
            const code = (value) => value && value.length <= 3 ? value.toUpperCase() : value;

            return [
                c.city || c.town || c.place,
                c.county,
                code(c.state || c.province || c.region),
                code(c.country)
            ].filter(Boolean).join(', ');
        },
        github: function() {
            const match = String(this.source.url || '').match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
            if (!match) return null;
            return `https://github.com/${match[1]}/${match[2]}/blob/${match[3]}/${match[4]}`;
        }
    },
    methods: {
        fmtDate,
        fmtCount,
        fmtSize,
        isWebUrl,
        urlHost,
        protocol: function(protocol) {
            return protocol === 'ESRI' ? 'ArcGIS' : protocol.toUpperCase();
        },
        external: function(url) {
            window.open(url, '_blank', 'noopener');
        },
        updateData: async function(job) {
            await window.std(`/api/data/${job.id}`, {
                method: 'PATCH',
                body: {
                    fabric: job.fabric
                }
            });
        }
    }
}
</script>
