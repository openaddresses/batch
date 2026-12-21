import test from 'node:test';
import assert from 'node:assert/strict';
import Validator from '../lib/validator.js';

test('Valid Feature', () => {
    const validator = new Validator('addresses');
    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: 'Main Street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 1,
        failures: {
            geometry: 0,
            number: 0,
            street: 0
        }
    }, 'expected stats');
});

test('Missing Number', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            street: 'main street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 0,
            number: 1,
            street: 0
        }
    }, 'expected stats');
});

test('Empty Number', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '',
            street: 'main street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 0,
            number: 1,
            street: 0
        }
    }, 'expected stats');
});

test('Whitespace Number', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: ' \t ',
            street: 'Main Street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 0,
            number: 1,
            street: 0
        }
    }, 'expected stats');
});

test('Too Large Number', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '12345678901',
            street: 'Main Street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 0,
            number: 1,
            street: 0
        }
    }, 'expected stats');
});

test('Number Range Length', () => {
    const check = (number) => {
        const validator = new Validator('addresses');
        validator.test({
            type: 'Feature',
            properties: { number, street: 'Main Street' },
            geometry: { type: 'Point', coordinates: [13.43232, 43.43245] }
        });
        return validator.stats.valid === 1;
    };

    assert.equal(check('1084-1088'), true, '4 digit range');
    assert.equal(check('10844-10848'), true, '5 digit range');
    assert.equal(check('10844-10848a'), true, '5 digit range with suffix');
    assert.equal(check('108440-108480'), true, '6 digit range');
    assert.equal(check('1084400-1084800'), false, '7 digit range');
    assert.equal(check('12345678901'), false, '11 digit number');
});

test('Missing Street', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '123'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 0,
            number: 0,
            street: 1
        }
    }, 'expected stats');
});

test('Empty Street', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: ''
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 0,
            number: 0,
            street: 1
        }
    }, 'expected stats');
});

test('Invalid Coords - No Geom', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: 'Main St'
        },
        geometry: false
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 1,
            number: 0,
            street: 0
        }
    }, 'expected stats');
});
test('Invalid Coords - Lng', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: 'Main St'
        },
        geometry: {
            type: 'Point',
            coordinates: [-181, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 1,
            number: 0,
            street: 0
        }
    }, 'expected stats');
});

test('Invalid Coords - Lat', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: 'Main St'
        },
        geometry: {
            type: 'Point',
            coordinates: [-180, -91]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 0,
        failures: {
            geometry: 1,
            number: 0,
            street: 0
        }
    }, 'expected stats');
});

test('Multi Features', () => {
    const validator = new Validator('addresses');

    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: 'Main Street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    validator.test({
        type: 'Feature',
        properties: {
            number: '123',
            street: ''
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    validator.test({
        type: 'Feature',
        properties: {
            number: '456',
            street: 'Maple Street'
        },
        geometry: {
            type: 'Point',
            coordinates: [13.43232, 43.43245]
        }
    });

    assert.deepEqual(validator.stats, {
        valid: 2,
        failures: {
            geometry: 0,
            number: 0,
            street: 1
        }
    });
});
