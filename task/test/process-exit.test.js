import test from 'node:test';
import assert from 'node:assert/strict';
import { processExitError } from '../task.js';

test('processExitError: clean exit is not an error', () => {
    assert.equal(processExitError(0, null), null);
});

test('processExitError: signal is reported by name', () => {
    assert.equal(processExitError(null, 'SIGKILL').message, 'openaddr-process-one was killed by SIGKILL');
});

test('processExitError: non-zero exit code is reported', () => {
    assert.equal(processExitError(1, null).message, 'openaddr-process-one exited with code 1');
});
