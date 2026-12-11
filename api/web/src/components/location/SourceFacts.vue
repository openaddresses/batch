<template>
    <div class='datagrid'>
        <div
            v-if='facts.attribution'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Publisher
            </div>
            <div
                class='datagrid-content'
                v-text='facts.attribution'
            />
        </div>

        <div
            v-if='facts.website'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Website
            </div>
            <div class='datagrid-content text-break'>
                <a
                    v-if='isWebUrl(facts.website)'
                    :href='facts.website'
                    target='_blank'
                    rel='noopener noreferrer'
                    v-text='urlHost(facts.website)'
                />
                <span
                    v-else
                    v-text='facts.website'
                />
            </div>
        </div>

        <div
            v-if='facts.contact'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Contact
            </div>
            <div class='datagrid-content'>
                <div
                    v-if='facts.contact.name'
                    class='fw-bold'
                    v-text='facts.contact.name'
                />
                <div
                    v-if='facts.contact.title'
                    class='text-muted'
                    v-text='facts.contact.title'
                />
                <div
                    v-if='facts.contact.email'
                    class='d-flex align-items-center text-break'
                >
                    <IconMail
                        :size='16'
                        stroke='1'
                        class='me-1 flex-shrink-0'
                    />
                    <a
                        :href='`mailto:${facts.contact.email}`'
                        v-text='facts.contact.email'
                    />
                </div>
                <div
                    v-if='facts.contact.phone'
                    class='d-flex align-items-center'
                >
                    <IconPhone
                        :size='16'
                        stroke='1'
                        class='me-1 flex-shrink-0'
                    />
                    <a
                        :href='`tel:${facts.contact.phone}`'
                        v-text='facts.contact.phone'
                    />
                </div>
                <div
                    v-if='facts.contact.address'
                    class='d-flex align-items-center'
                >
                    <IconMapPin
                        :size='16'
                        stroke='1'
                        class='me-1 flex-shrink-0'
                    />
                    <span v-text='facts.contact.address' />
                </div>
            </div>
        </div>

        <div
            v-if='facts.license'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                License
            </div>
            <div class='datagrid-content'>
                <div class='text-break'>
                    <a
                        v-if='isWebUrl(facts.license.url)'
                        :href='facts.license.url'
                        target='_blank'
                        rel='noopener noreferrer'
                        v-text='facts.license.text || urlHost(facts.license.url)'
                    />
                    <span
                        v-else
                        v-text='facts.license.text || facts.license.url'
                    />
                </div>
                <div class='d-flex flex-wrap gap-1 mt-1'>
                    <span
                        v-if='facts.license.attribution === true'
                        class='badge bg-blue-lt'
                    >Attribution required</span>
                    <span
                        v-if='facts.license.attribution === false'
                        class='badge bg-green-lt'
                    >No attribution required</span>
                    <span
                        v-if='facts.license.share_alike === true'
                        class='badge bg-orange-lt'
                    >Share-alike</span>
                    <span
                        v-if='facts.license.presumed === true'
                        class='badge bg-secondary-lt'
                        title='No explicit license was published; terms are presumed'
                    >Presumed</span>
                </div>
                <div
                    v-if='facts.license.remarks'
                    class='text-muted small mt-1'
                    v-text='facts.license.remarks'
                />
            </div>
        </div>

        <div
            v-if='facts.frequency'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Update Frequency
            </div>
            <div
                class='datagrid-content text-capitalize'
                v-text='facts.frequency'
            />
        </div>

        <div
            v-if='facts.year'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Data Year
            </div>
            <div
                class='datagrid-content'
                v-text='facts.year'
            />
        </div>

        <div
            v-if='facts.language'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Language
            </div>
            <div
                class='datagrid-content'
                v-text='language'
            />
        </div>

        <div
            v-if='facts.note'
            class='datagrid-item'
        >
            <div class='datagrid-title'>
                Note
            </div>
            <div
                class='datagrid-content'
                v-text='facts.note'
            />
        </div>
    </div>
</template>

<script>
import {
    IconMail,
    IconMapPin,
    IconPhone
} from '@tabler/icons-vue';
import { isWebUrl, urlHost } from '../../util/format.js';

export default {
    name: 'SourceFacts',
    components: {
        IconMail,
        IconMapPin,
        IconPhone
    },
    props: {
        facts: {
            type: Object,
            required: true
        }
    },
    computed: {
        language: function() {
            try {
                return new Intl.DisplayNames(['en'], { type: 'language' }).of(this.facts.language);
            } catch {
                return this.facts.language;
            }
        }
    },
    methods: {
        isWebUrl,
        urlHost
    }
}
</script>
