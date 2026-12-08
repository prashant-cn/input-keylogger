const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
    createInputLogger,
    sanitizeKey,
    DEFAULT_SHIFT_MAP
} = require('../src/app');

function createHarness(initialCapsLock = false) {
    let listener = null;
    let startCalls = 0;
    let stopCalls = 0;
    let capsLock = initialCapsLock;

    const mockKeylogger = {
        start(cb) {
            startCalls += 1;
            listener = cb;
        },
        stop() {
            stopCalls += 1;
            listener = null;
        }
    };

    const mockCmk = {
        getModifierState(name) {
            assert.equal(name, 'capslock');
            return capsLock;
        }
    };

    const emit = (key, isKeyUp, keyCode) => {
        if (!listener) {
            throw new Error('No active keylogger listener');
        }
        listener(key, isKeyUp, keyCode);
    };

    const typeKey = (key, keyCode) => {
        emit(key, false, keyCode);
        emit(key, true, keyCode);
    };

    const logger = createInputLogger({ keylogger: mockKeylogger, cmk: mockCmk });

    return {
        logger,
        emit,
        typeKey,
        setCapsLock(next) {
            capsLock = next;
        },
        getStats() {
            return { startCalls, stopCalls, hasListener: listener !== null };
        }
    };
}

test('sanitizeKey handles Shift symbols, Caps Lock XOR Shift, and multi-char names', () => {
    assert.equal(sanitizeKey('A', false, false), 'a');
    assert.equal(sanitizeKey('A', true, false), 'A');
    assert.equal(sanitizeKey('A', false, true), 'A');
    assert.equal(sanitizeKey('A', true, true), 'a');

    assert.equal(sanitizeKey('1', true, false), '!');
    assert.equal(sanitizeKey('/', true, false), '?');
    assert.equal(sanitizeKey(';', true, false), ':');
    assert.equal(sanitizeKey("'", true, false), '"');

    assert.equal(sanitizeKey('Escape', false, false), 'Escape');
    assert.equal(sanitizeKey('CapsLock', false, false), 'CapsLock');
    assert.equal(sanitizeKey('F5', true, false), 'F5');
    assert.equal(DEFAULT_SHIFT_MAP[';'], ':');
});

test('logEverything emits key-up events, skips Shift, and handles Caps Lock without crashing', () => {
    const h = createHarness(false);
    const events = [];

    const stop = h.logger.logEverything((evt) => events.push(evt));

    h.typeKey('A', 65);
    // Caps Lock toggle does not throw TypeError
    h.emit('CapsLock', false, 20);
    h.setCapsLock(true);
    h.emit('CapsLock', true, 20);

    // Hold Left Shift while Caps Lock is on -> lowercase 'b'
    h.emit('Shift', false, 160);
    h.typeKey('B', 66);
    h.emit('Shift', true, 160);

    assert.deepEqual(events, [
        { key: 'a', keyCode: 65, isKeyUp: true },
        { key: 'CapsLock', keyCode: 20, isKeyUp: true },
        { key: 'b', keyCode: 66, isKeyUp: true }
    ]);

    stop();
    assert.equal(h.getStats().stopCalls, 1);
});

test('logStatements buffers words, handles Backspace/Space/specialKeys, and flushes only on Enter key-up', () => {
    const h = createHarness(false);
    const statements = [];

    const stop = h.logger.logStatements((s) => statements.push(s));

    h.typeKey('H', 72);
    h.typeKey('I', 73);
    h.typeKey('X', 88);
    h.typeKey('Backspace', 8);
    h.typeKey('Spacebar', 32);

    // Shift + 1 -> '!'
    h.emit('Shift', false, 160);
    h.typeKey('1', 49);
    h.emit('Shift', true, 160);

    // Non-printable special keys and F-keys are ignored
    h.typeKey('Control', 162);
    h.typeKey('F2', 113);
    h.typeKey('ArrowLeft', 37);

    // Enter key-down must NOT flush yet
    h.emit('Enter', false, 13);
    assert.deepEqual(statements, []);

    // Enter key-up flushes buffered statement
    h.emit('Enter', true, 13);
    assert.deepEqual(statements, ['hi !']);

    // Empty Enter does not emit empty statement
    h.typeKey('Enter', 13);
    assert.deepEqual(statements, ['hi !']);

    stop();
});

test('holding both Shift keys keeps Shift active until both are released', () => {
    const h = createHarness(false);
    const statements = [];

    const stop = h.logger.logStatements((s) => statements.push(s));

    h.emit('Shift', false, 160);
    h.emit('Shift', false, 161);
    h.typeKey('A', 65);
    h.emit('Shift', true, 160); // Right Shift still held
    h.typeKey('B', 66);
    h.emit('Shift', true, 161); // Both released
    h.typeKey('C', 67);
    h.typeKey('Enter', 13);

    assert.deepEqual(statements, ['ABc']);
    stop();
});

test('logToFile writes sanitized lines asynchronously with trailing newlines', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'keylogger-test-'));
    const logPath = path.join(tempDir, 'out.log');

    try {
        const h = createHarness(false);
        const stopFile = h.logger.logToFile(logPath);

        h.typeKey('A', 65);
        h.typeKey('B', 66);
        h.typeKey('Backspace', 8);
        h.typeKey('C', 67);
        h.typeKey('Enter', 13);

        h.typeKey('D', 68);
        h.typeKey('Enter', 13);

        await stopFile.flush();
        stopFile();

        const contents = fs.readFileSync(logPath, 'utf8');
        assert.equal(contents, 'ac\nd\n');
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test('logToFile invokes onError on write failure', async () => {
    const errors = [];
    const mockFs = {
        promises: {
            async appendFile() {
                throw new Error('disk full');
            }
        }
    };

    const h = createHarness(false);
    const logger = createInputLogger({
        keylogger: {
            start: (cb) => {
                h._cb = cb;
            },
            stop: () => {}
        },
        cmk: { getModifierState: () => false },
        fs: mockFs
    });

    const stopFile = logger.logToFile('fake.log', {
        onError: (err) => errors.push(err)
    });

    h._cb('A', true, 65);
    h._cb('Enter', true, 13);

    await stopFile.flush();
    stopFile();

    assert.equal(errors.length, 1);
    assert.equal(errors[0].message, 'disk full');
});

test('multiplexes multiple subscribers on one native hook and stops cleanly', () => {
    const h = createHarness(false);
    const keyEvents = [];
    const statements = [];

    const stopEverything = h.logger.logEverything((e) => keyEvents.push(e.key));
    const stopStatements = h.logger.logStatements((s) => statements.push(s));

    assert.equal(h.getStats().startCalls, 1);

    h.typeKey('O', 79);
    h.typeKey('K', 75);
    h.typeKey('Enter', 13);

    assert.deepEqual(keyEvents, ['o', 'k', 'Enter']);
    assert.deepEqual(statements, ['ok']);

    stopEverything();
    assert.equal(h.getStats().stopCalls, 0);
    assert.equal(h.getStats().hasListener, true);

    stopStatements();
    assert.equal(h.getStats().stopCalls, 1);
    assert.equal(h.getStats().hasListener, false);

    // Calling stop() again is idempotent
    h.logger.stop();
    assert.equal(h.getStats().stopCalls, 1);
});

test('validates arguments and explicit consent=false rejection', () => {
    const h = createHarness(false);

    assert.throws(() => h.logger.logEverything(null), TypeError);
    assert.throws(() => h.logger.logStatements('not-a-fn'), TypeError);
    assert.throws(() => h.logger.logToFile('   '), TypeError);
    assert.throws(() => h.logger.logEverything(() => {}, { consent: false }), /consent/i);
    assert.throws(() => h.logger.logEverything(() => {}, { onError: 123 }), TypeError);
});
