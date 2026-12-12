import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import std from '../std.js';
import { resendVerification } from './verify.js';

let reloads;
let requests;

function respond(status, body) {
    globalThis.fetch = async (url, opts) => {
        requests.push({ url: String(url), opts });
        return { status, json: async () => body };
    };
}

beforeEach(() => {
    reloads = 0;
    requests = [];
    globalThis.window = {
        location: {
            origin: 'https://batch.example.com',
            reload: () => { reloads++; }
        }
    };
    globalThis.localStorage = { token: 'abc' };
    std();
});

test('std reloads and logs out on a 401 by default', async () => {
    respond(401, { status: 401, message: 'Invalid session' });

    await window.std('/api/login');

    assert.equal(reloads, 1);
    assert.equal(localStorage.token, undefined);
});

test('std throws on a 401 without reloading when redirect is false', async () => {
    respond(401, { status: 401, message: 'Invalid or Expired Verify Token' });

    await assert.rejects(window.std('/api/login/verify?token=1337', {}, false), (err) => {
        assert.equal(err.message, 'Invalid or Expired Verify Token');
        assert.equal(err.status, 401);
        return true;
    });

    assert.equal(reloads, 0);
    assert.equal(localStorage.token, 'abc');
});

test('std keeps the status on other errors', async () => {
    respond(403, { status: 403, message: 'User has not confirmed email' });

    await assert.rejects(window.std('/api/login', { method: 'POST', body: {} }), (err) => {
        assert.equal(err.message, 'User has not confirmed email');
        assert.equal(err.status, 403);
        return true;
    });
});

test('resendVerification posts the username', async () => {
    respond(200, { username: 'ernie' });

    assert.equal(await resendVerification('ernie'), 'sent');
    assert.equal(requests[0].url, 'https://batch.example.com/api/user');
    assert.equal(requests[0].opts.method, 'POST');
    assert.deepEqual(JSON.parse(requests[0].opts.body), { username: 'ernie' });
});

test('resendVerification reports an already verified account', async () => {
    respond(400, { status: 400, message: 'User is already verified' });

    assert.equal(await resendVerification('ernie'), 'verified');
});

test('resendVerification answers the same for an unknown account', async () => {
    respond(404, { status: 404, message: 'User not found' });

    assert.equal(await resendVerification('nobody'), 'sent');
});

test('resendVerification passes other errors on', async () => {
    respond(500, { status: 500, message: 'Internal User Error' });

    await assert.rejects(resendVerification('ernie'), /Internal User Error/);
});
