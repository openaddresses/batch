<template>
    <div class='page page-center'>
        <div class='container container-normal py-4'>
            <div class='row align-items-center g-4'>
                <div class='col-lg'>
                    <div class='container-tight'>
                        <div class='card card-md'>
                            <div class='card-body'>
                                <div
                                    class='text-center'
                                    style='margin-bottom: 24px;'
                                >
                                    <img
                                        src='/logo.jpg'
                                        height='150'
                                    >
                                </div>

                                <TablerLoading
                                    v-if='loading'
                                    :desc='user ? "Sending Email" : "Verifying Email"'
                                />
                                <template v-else-if='verified'>
                                    <h2 class='h2 text-center mb-4'>
                                        Email Verified!
                                    </h2>
                                    <div class='text-center'>
                                        Thanks for confirming your email
                                    </div>
                                    <button
                                        class='btn btn-primary w-100 mt-4'
                                        @click='$router.push({ path: "/login" })'
                                    >
                                        Login
                                    </button>
                                </template>
                                <template v-else-if='resent'>
                                    <h2 class='h2 text-center mb-4'>
                                        Check Your Email
                                    </h2>
                                    <div class='text-center'>
                                        <template v-if='resent === "verified"'>
                                            This account is already verified, so you can log in.
                                        </template>
                                        <template v-else>
                                            If that account still needs verifying, a new verification link is on its way.
                                        </template>
                                    </div>
                                    <button
                                        class='btn btn-primary w-100 mt-4'
                                        @click='$router.push({ path: "/login" })'
                                    >
                                        Login
                                    </button>
                                </template>
                                <template v-else>
                                    <h2 class='h2 text-center mb-4'>
                                        Verification Failed
                                    </h2>
                                    <div class='text-center mb-3'>
                                        <template v-if='error.status === 401'>
                                            This verification link is invalid or has expired.
                                        </template>
                                        <template v-else>
                                            {{ error.message }}
                                        </template>
                                        Enter your username or email to get a new link.
                                    </div>
                                    <div class='mb-3'>
                                        <label class='form-label'>Username or Email</label>
                                        <input
                                            v-model='user'
                                            type='text'
                                            class='form-control'
                                            placeholder='your@email.com'
                                            autocomplete='off'
                                            @keyup.enter='resend'
                                        >
                                    </div>
                                    <button
                                        type='submit'
                                        class='btn btn-primary w-100'
                                        :disabled='!user.trim().length'
                                        @click='resend'
                                    >
                                        Send New Verification Email
                                    </button>
                                </template>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { TablerLoading } from '@tak-ps/vue-tabler';
import { resendVerification } from '../util/verify.js';

export default {
    name: 'Verify',
    components: {
        TablerLoading
    },
    props: [],
    data: function() {
        return {
            loading: true,
            verified: false,
            error: null,
            user: '',
            resent: false
        }
    },
    mounted: async function() {
        await this.verify();
    },
    methods: {
        verify: async function() {
            this.loading = true;

            try {
                const token = encodeURIComponent(this.$route.query.token || '');
                await window.std(`/api/login/verify?token=${token}`, {}, false);
                this.verified = true;
            } catch (err) {
                this.error = err;
            } finally {
                this.loading = false;
            }
        },
        resend: async function() {
            if (!this.user.trim().length) return;

            this.loading = true;

            try {
                this.resent = await resendVerification(this.user.trim());
            } finally {
                this.loading = false;
            }
        }
    }
}
</script>
