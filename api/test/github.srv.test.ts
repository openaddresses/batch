import test from 'node:test';
import assert from 'assert';
import { createHmac } from 'node:crypto';
import Flight from './flight.js';

const flight = new Flight();
flight.init();
flight.takeoff();

const payload = JSON.stringify({ zen: 'Keep it logically awesome.' });

function sign(body: string): string {
    return 'sha256=' + createHmac('sha256', String(process.env.GithubSecret)).update(body).digest('hex');
}

test('POST: /api/github/event - missing signature', async () => {
    const res = await flight.fetch('/api/github/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-github-event': 'ping' },
        body: payload,
    }, { json: false });

    assert.equal(res.status, 400);
    assert.equal(res.body, 'Invalid X-Hub-Signature');
});

test('POST: /api/github/event - invalid signature', async () => {
    const res = await flight.fetch('/api/github/event', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-github-event': 'ping',
            'x-hub-signature-256': sign(payload + ' '),
        },
        body: payload,
    }, { json: false });

    assert.equal(res.status, 400);
    assert.equal(res.body, 'Invalid X-Hub-Signature');
});

test('POST: /api/github/event - legacy sha1 header only', async () => {
    const res = await flight.fetch('/api/github/event', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-github-event': 'ping',
            'x-hub-signature': 'sha1=' + createHmac('sha1', String(process.env.GithubSecret)).update(payload).digest('hex'),
        },
        body: payload,
    }, { json: false });

    assert.equal(res.status, 400);
});

test('POST: /api/github/event - valid signature, invalid JSON', async () => {
    const res = await flight.fetch('/api/github/event', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-github-event': 'ping',
            'x-hub-signature-256': sign('{not json'),
        },
        body: '{not json',
    }, { json: false });

    assert.equal(res.status, 400);
    assert.match(String(res.body), /^Invalid JSON Body/);
});

test('POST: /api/github/event - valid signature', async () => {
    const res = await flight.fetch('/api/github/event', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-github-event': 'ping',
            'x-hub-signature-256': sign(payload),
        },
        body: payload,
    }, { json: false });

    assert.equal(res.status, 200);
    assert.equal(res.body, 'Accepted but ignored');
});

flight.landing();
