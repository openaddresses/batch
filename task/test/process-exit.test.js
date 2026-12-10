import test from 'tape';
import { processExitError } from '../task.js';

test('processExitError: clean exit is not an error', (t) => {
    t.equals(processExitError(0, null), null);
    t.end();
});

test('processExitError: signal is reported by name', (t) => {
    t.equals(processExitError(null, 'SIGKILL').message, 'openaddr-process-one was killed by SIGKILL');
    t.end();
});

test('processExitError: non-zero exit code is reported', (t) => {
    t.equals(processExitError(1, null).message, 'openaddr-process-one exited with code 1');
    t.end();
});
