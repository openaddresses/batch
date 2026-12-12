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
                                <h2 class='h2 text-center mb-4'>
                                    Login to your account
                                </h2>
                                <div
                                    v-if='unverified'
                                    class='alert alert-warning'
                                >
                                    <div class='w-100'>
                                        <template v-if='resent === "sent"'>
                                            A new verification link is on its way. Check your email, then log in.
                                        </template>
                                        <template v-else-if='resent === "verified"'>
                                            This account is already verified. Try logging in again.
                                        </template>
                                        <template v-else>
                                            <div>
                                                This account's email hasn't been verified yet. Use the link in your verification email, or get a new one.
                                            </div>
                                            <button
                                                class='btn btn-warning w-100 mt-2'
                                                :disabled='loading'
                                                @click='resend'
                                            >
                                                Send New Verification Email
                                            </button>
                                        </template>
                                    </div>
                                </div>
                                <div class='mb-3'>
                                    <label class='form-label'>Username or Email</label>
                                    <input
                                        v-model='username'
                                        type='text'
                                        class='form-control'
                                        placeholder='your@email.com'
                                        autocomplete='off'
                                        @keyup.enter='createLogin'
                                    >
                                </div>
                                <div class='mb-2'>
                                    <label class='form-label'>
                                        Password
                                        <span class='form-label-description'>
                                            <a
                                                class='cursor-pointer'
                                                @click='$router.push("/login/forgot")'
                                            >Forgot Password</a>
                                        </span>
                                    </label>
                                    <div class='input-group input-group-flat'>
                                        <input
                                            v-model='password'
                                            type='password'
                                            class='form-control'
                                            placeholder='Your password'
                                            autocomplete='off'
                                            @keyup.enter='createLogin'
                                        >
                                    </div>
                                </div>
                                <div class='form-footer'>
                                    <button
                                        type='submit'
                                        class='btn btn-primary w-100'
                                        @click='createLogin'
                                    >
                                        Sign In
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div class='text-center text-muted mt-3'>
                            Don't have account yet? <a
                                class='cursor-pointer'
                                @click='$router.push("/register")'
                            >Create Account</a>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { resendVerification } from '../util/verify.js';

export default {
    name: 'Login',
    props: [],
    data: function() {
        return {
            loading: false,
            username: '',
            password: '',
            unverified: false,
            resent: false
        }
    },
    methods: {
        createLogin: async function() {
            this.unverified = false;
            this.resent = false;

            try {
                this.loading = true;

                const body = await window.std('/api/login', {
                    method: 'POST',
                    body: {
                        username: this.username,
                        password: this.password
                    }
                });

                this.loading = false;

                localStorage.token = body.token;

                this.$emit('auth');
                this.$router.push('/data')
            } catch (err) {
                this.loading = false;

                if (err.status === 403 && err.message === 'User has not confirmed email') {
                    this.unverified = true;
                    return;
                }

                throw err;
            }
        },
        resend: async function() {
            this.loading = true;

            try {
                this.resent = await resendVerification(this.username);
            } finally {
                this.loading = false;
            }
        }
    }
}
</script>
