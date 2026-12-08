const fs = require('fs');

/**
 * Default US QWERTY Shift symbol mappings for characters reported by keylogger.js.
 */
const DEFAULT_SHIFT_MAP = Object.freeze({
    '`': '~',
    '1': '!',
    '2': '@',
    '3': '#',
    '4': '$',
    '5': '%',
    '6': '^',
    '7': '&',
    '8': '*',
    '9': '(',
    '0': ')',
    '-': '_',
    '=': '+',
    '[': '{',
    ']': '}',
    '\\': '|',
    ';': ':',
    "'": '"',
    ',': '<',
    '.': '>',
    '/': '?'
});

/**
 * Windows virtual-key codes for non-printable navigation, modifier, function, and media keys.
 */
const DEFAULT_SPECIAL_KEYS = Object.freeze([
    9,   // Tab
    16,  // Shift
    17,  // Control
    18,  // Alt
    19,  // Pause
    20,  // CapsLock
    27,  // Escape
    33,  // PageUp
    34,  // PageDown
    35,  // End
    36,  // Home
    37,  // ArrowLeft
    38,  // ArrowUp
    39,  // ArrowRight
    40,  // ArrowDown
    44,  // PrintScreen
    45,  // Insert
    46,  // Delete
    91,  // Left Windows / Meta
    92,  // Right Windows / Meta
    93,  // Context Menu / Apps
    112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, // F1-F12
    124, 125, 126, 127, 128, 129, 130, 131,                     // F13-F20
    144, // NumLock
    145, // ScrollLock
    160, // Left Shift
    161, // Right Shift
    162, // Left Control
    163, // Right Control
    164, // Left Alt
    165, // Right Alt
    173, // Volume Mute
    174, // Volume Down
    175, // Volume Up
    176, // Media Next Track
    177, // Media Previous Track
    178, // Media Stop
    179, // Media Play/Pause
    255  // Unassigned / OEM Fn
]);

const SHIFT_KEY_CODES = new Set([16, 160, 161]);
const KEY_CODE_BACKSPACE = 8;
const KEY_CODE_ENTER = 13;
const KEY_CODE_SPACE = 32;

const isShiftKey = (key, keyCode) => SHIFT_KEY_CODES.has(keyCode) || key === 'Shift';

/**
 * Normalizes a key string using Shift and Caps Lock state.
 *
 * @param {string} key
 * @param {boolean} isShiftActive
 * @param {boolean} capsLockState
 * @param {Record<string, string>} [shiftMap]
 * @returns {string}
 */
const sanitizeKey = (key, isShiftActive, capsLockState, shiftMap = DEFAULT_SHIFT_MAP) => {
    if (typeof key !== 'string') {
        return '';
    }

    if (isShiftActive && Object.prototype.hasOwnProperty.call(shiftMap, key)) {
        return shiftMap[key];
    }

    // Only single ASCII letters change case; multi-character key names (e.g. "Escape") are preserved.
    if (/^[a-zA-Z]$/.test(key)) {
        const shouldUppercase = Boolean(capsLockState) !== Boolean(isShiftActive);
        return shouldUppercase ? key.toUpperCase() : key.toLowerCase();
    }

    return key;
};

const validateOptions = (options = {}) => {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
        throw new TypeError('options must be an object');
    }
    if (options.consent === false) {
        throw new Error('Explicit user consent is required to start input logging');
    }
    if (options.onError !== undefined && typeof options.onError !== 'function') {
        throw new TypeError('options.onError must be a function');
    }
};

/**
 * Creates an isolated input logger instance with its own listener multiplexer and Shift state.
 *
 * @param {object} [deps]
 */
const createInputLogger = (deps = {}) => {
    let keyloggerImpl = deps.keylogger || null;
    let cmkImpl = deps.cmk || null;
    const fsImpl = deps.fs || fs;

    const getKeylogger = () => {
        if (!keyloggerImpl) {
            keyloggerImpl = require('keylogger.js');
        }
        return keyloggerImpl;
    };

    const getCmk = () => {
        if (!cmkImpl) {
            cmkImpl = require('control-modifier-keys');
        }
        return cmkImpl;
    };

    const subscribers = new Set();
    const activeShiftKeys = new Set();
    let isNativeHookActive = false;

    const handleNativeEvent = (key, isKeyUp, keyCode) => {
        if (isShiftKey(key, keyCode)) {
            if (isKeyUp) {
                activeShiftKeys.delete(keyCode);
            } else {
                activeShiftKeys.add(keyCode);
            }
            return;
        }

        const isShiftActive = activeShiftKeys.size > 0;
        const capsLockState = Boolean(getCmk().getModifierState('capslock'));

        for (const subscriber of Array.from(subscribers)) {
            try {
                subscriber({ key, isKeyUp, keyCode, isShiftActive, capsLockState });
            } catch (err) {
                if (typeof subscriber.onError === 'function') {
                    subscriber.onError(err);
                }
            }
        }
    };

    const subscribe = (handler, onError) => {
        if (typeof onError === 'function') {
            handler.onError = onError;
        }
        subscribers.add(handler);

        if (!isNativeHookActive) {
            isNativeHookActive = true;
            getKeylogger().start(handleNativeEvent);
        }

        let active = true;
        return () => {
            if (!active) {
                return;
            }
            active = false;
            subscribers.delete(handler);

            if (subscribers.size === 0 && isNativeHookActive) {
                isNativeHookActive = false;
                activeShiftKeys.clear();
                getKeylogger().stop();
            }
        };
    };

    const stop = () => {
        subscribers.clear();
        activeShiftKeys.clear();
        if (isNativeHookActive) {
            isNativeHookActive = false;
            getKeylogger().stop();
        }
    };

    const logEverything = (callback, options = {}) => {
        if (typeof callback !== 'function') {
            throw new TypeError('callback must be a function');
        }
        validateOptions(options);

        const shiftMap = options.shiftMap || DEFAULT_SHIFT_MAP;

        return subscribe(({ key, isKeyUp, keyCode, isShiftActive, capsLockState }) => {
            if (!isKeyUp) {
                return;
            }

            const sanitized = sanitizeKey(key, isShiftActive, capsLockState, shiftMap);
            callback({ key: sanitized, keyCode, isKeyUp });
        }, options.onError);
    };

    const subscribeStatements = (onStatement, options = {}) => {
        const shiftMap = options.shiftMap || DEFAULT_SHIFT_MAP;
        const specialKeysSet = new Set(options.specialKeys || DEFAULT_SPECIAL_KEYS);
        let buffer = [];

        return subscribe(({ key, isKeyUp, keyCode, isShiftActive, capsLockState }) => {
            if (!isKeyUp) {
                return;
            }

            if (keyCode === KEY_CODE_SPACE) {
                buffer.push(' ');
                return;
            }

            if (keyCode === KEY_CODE_BACKSPACE) {
                buffer.pop();
                return;
            }

            if (keyCode === KEY_CODE_ENTER) {
                if (buffer.length > 0) {
                    const statement = buffer.join('');
                    buffer = [];
                    onStatement(statement);
                }
                return;
            }

            if (specialKeysSet.has(keyCode)) {
                return;
            }

            const sanitized = sanitizeKey(key, isShiftActive, capsLockState, shiftMap);
            if (sanitized.length === 1 && sanitized !== '\0') {
                buffer.push(sanitized);
            }
        }, options.onError);
    };

    const logStatements = (callback, options = {}) => {
        if (typeof callback !== 'function') {
            throw new TypeError('callback must be a function');
        }
        validateOptions(options);

        return subscribeStatements(callback, options);
    };

    const logToFile = (fileName, options = {}) => {
        if (typeof fileName !== 'string' || fileName.trim().length === 0) {
            throw new TypeError('fileName must be a non-empty string');
        }
        validateOptions(options);

        const eol = typeof options.eol === 'string' ? options.eol : '\n';
        const onError = options.onError || ((err) => console.error('Failed to append keylog:', err));
        let writeQueue = Promise.resolve();

        const unsubscribe = subscribeStatements((statement) => {
            writeQueue = writeQueue
                .then(() => fsImpl.promises.appendFile(fileName, `${statement}${eol}`, 'utf8'))
                .catch(onError);
        }, options);

        const stopLogger = () => unsubscribe();
        stopLogger.flush = () => writeQueue;
        return stopLogger;
    };

    return {
        logEverything,
        logStatements,
        logToFile,
        stop
    };
};

const defaultLogger = createInputLogger();

module.exports = {
    logEverything: defaultLogger.logEverything,
    logStatements: defaultLogger.logStatements,
    logToFile: defaultLogger.logToFile,
    stop: defaultLogger.stop,
    createInputLogger,
    sanitizeKey,
    DEFAULT_SHIFT_MAP,
    DEFAULT_SPECIAL_KEYS
};
