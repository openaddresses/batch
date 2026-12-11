import test from 'node:test';
import assert from 'node:assert/strict';
import Job from '../lib/job.js';

test('Count: 10% Reduction', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 90,
            stats: {
                counts: { },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: { },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, {
        status: 'Warn'
    }, 'job.status: Warn');
    assert.deepEqual(job_err, [{
        job: 1,
        message: 'Feature count dropped by 10'
    }], 'joberror: Feature count dropped by 10');
});

test('Count: 9% Reduction', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {},
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {},
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, false);
    assert.deepEqual(job_err, []);
});

test('Address Count: 10% Reduction', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 90
                },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100
                },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, {
        status: 'Warn'
    }, 'job.status: Warn');

    assert.deepEqual(job_err, [{
        job: 1,
        message: '"number" prop dropped by 10'
    }], 'joberror: "number" prop dropped by 10');
});

test('Address Count: 9% Reduction', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 91
                },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100
                },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, false);
    assert.deepEqual(job_err, []);
});

test('Street Count: 10% Reduction', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 100,
                    street: 90
                },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100,
                    street: 100
                },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, {
        status: 'Warn'
    }, 'job.status: Warn');

    assert.deepEqual(job_err, [{
        job: 1,
        message: '"street" prop dropped by 10'
    }], 'joberror: "street" prop dropped by 10');
});

test('Street Count: 9% Reduction', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 100,
                    street: 91
                },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100,
                    street: 100
                },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, false);
    assert.deepEqual(job_err, []);
});

test('Address Count: No Addresses', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 0,
                    street: 91
                },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100,
                    street: 100
                },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, { status: 'Warn' });
    assert.deepEqual(job_err, [
        { job: 1, message: '"number" prop dropped by 100' },
        { job: 1, message: 'Number fields are all empty' }
    ]);
});

test('Address Count: No Streets', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 0,
                    street: 0
                },
                validity: {}
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100,
                    street: 100
                },
                validity: {}
            }
        }
    });

    assert.deepEqual(job_update, { status: 'Warn' });
    assert.deepEqual(job_err, [
        { job: 1, message: '"number" prop dropped by 100' },
        { job: 1, message: '"street" prop dropped by 100' },
        { job: 1, message: 'Number fields are all empty' },
        { job: 1, message: 'Street fields are all empty' }
    ]);
});

test('Address Count: No Valid Addresses', async () => {
    const job = new Job(true, 1);
    job.layer = 'addresses';

    let job_update = false;
    job.update = async (body) => {
        job_update = body;
    };

    const job_err = [];
    job.oa = {
        cmd: async (cmd, subcmd, body) => {
            job_err.push(body);
        }
    };

    await job.check_stats({ live : true }, {
        compare: {
            count: 91,
            stats: {
                counts: {
                    number: 0,
                    street: 0
                },
                validity: {
                    valid: 0
                }
            }
        },
        master: {
            count: 100,
            stats: {
                counts: {
                    number: 100,
                    street: 100
                }
            }
        }
    });

    assert.deepEqual(job_update, { status: 'Warn' });
    assert.deepEqual(job_err, [
        { job: 1, message: '"number" prop dropped by 100' },
        { job: 1, message: '"street" prop dropped by 100' },
        { job: 1, message: 'Number fields are all empty' },
        { job: 1, message: 'Street fields are all empty' },
        { job: 1, message: 'No Valid Address Features' }
    ]);
});
