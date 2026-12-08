# Input Keylogger (`@prashant_cn/input-keylogger`)

A lightweight Windows Node.js wrapper around [`keylogger.js`](https://github.com/aabuhijleh/keylogger.js) and [`control-modifier-keys`](https://github.com/VanBerlo/control-modifier-keys) for capturing global keyboard input events, reconstructing typed statements, and appending input to a local file.

> **Responsible Use Notice:** Only run keyboard-monitoring software on systems you own or where users have been explicitly informed and given consent. You can pass `{ consent: userHasConsented }` in options to enforce an explicit opt-in check at runtime.

## Features

- **Per-key event streaming (`logEverything`)**: Invokes a callback on key release (`isKeyUp: true`) with sanitized key values and virtual-key codes.
- **Line/statement buffering (`logStatements`)**: Accumulates printable keystrokes (handling Shift, Caps Lock, Space, and Backspace while filtering non-printable keys) and emits the buffered string on Enter key-up.
- **Async file logging (`logToFile`)**: Buffers keystrokes and appends each completed line (`\n`-delimited by default) to a local file via queued `fs.promises.appendFile` writes.
- **Multiplexed listeners & clean shutdown (`stop`)**: Multiple `log*` calls safely share a single underlying native hook, and each call returns an unsubscribe function.
- **TypeScript declarations**: Includes [index.d.ts](index.d.ts).

## Requirements & Platform Support

- **Windows (`win32`)**: `control-modifier-keys` calls Windows APIs (`<windows.h>` / `GetKeyState`), and key-code handling uses Windows virtual-key codes (`os: ["win32"]` in `package.json`).
- **Node.js** with native addon build support (`node-gyp` and C++ build tools, required by `keylogger.js` and `control-modifier-keys`).

## Installation

```bash
npm install @prashant_cn/input-keylogger
```

Or from a local clone:

```bash
git clone https://github.com/prashant-cn/input-keylogger.git
cd input-keylogger
npm install
```

## Usage

```javascript
const inputLogger = require('@prashant_cn/input-keylogger');

// 1. Listen to individual sanitized key-up events
const stopKeys = inputLogger.logEverything(({ key, keyCode, isKeyUp }) => {
  console.log({ key, keyCode, isKeyUp });
});

// 2. Listen to completed lines (submitted on Enter key-up)
const stopStatements = inputLogger.logStatements((statement) => {
  console.log('Statement:', statement);
});

// 3. Append captured lines asynchronously to a local file
const stopFile = inputLogger.logToFile('keystrokes.log', {
  consent: true,
  onError: (err) => console.error(err)
});

// Later, stop an individual listener or stop everything:
stopKeys();
stopStatements();
await stopFile.flush();
stopFile();
// Or: inputLogger.stop();
```

## API Reference

### `logEverything(callback, [options])`

Registers a listener for key-release events (`isKeyUp === true`), excluding Shift key releases (`16`, `160`, `161`). Returns an `unsubscribe()` function.

- `callback({ key, keyCode, isKeyUp })`:
  - `key` (`string`): Sanitized key string (adjusted for US Shift symbols and Caps Lock XOR Shift casing for single ASCII letters).
  - `keyCode` (`number`): Numeric Windows virtual-key code from `keylogger.js`.
  - `isKeyUp` (`boolean`): Always `true` when passed to `callback`.
- `options`:
  - `shiftMap` (`Record<string, string>`): Optional custom Shift character map (defaults to `DEFAULT_SHIFT_MAP`).
  - `consent` (`boolean`): If `false`, throws an `Error` before starting.
  - `onError` (`(error: unknown) => void`): Called if `callback` throws.

### `logStatements(callback, [options])`

Buffers printable keystrokes into an in-memory buffer, supports Space (`32`), Backspace (`8`), and ignores keys in `specialKeys` as well as non-printable/multi-character key names. When Enter (`13`) is released with a non-empty buffer, the buffer resets and `callback(statement)` is called. Returns an `unsubscribe()` function.

- `options`: Accepts `shiftMap`, `consent`, `onError`, and `specialKeys` (`readonly number[]`, defaults to `DEFAULT_SPECIAL_KEYS`).

### `logToFile(fileName, [options])`

Uses the same statement buffering as `logStatements` and appends each completed statement followed by `eol` (default `"\n"`) using queued async `fs.promises.appendFile` writes. Returns a `stop()` function with an attached `.flush()` method returning a `Promise<void>`.

- `fileName` (`string`): Non-empty path to the output file.
- `options`: Accepts `shiftMap`, `specialKeys`, `consent`, `onError`, and `eol` (`string`, defaults to `"\n"`).

### `stop()`

Removes all active subscribers, clears tracked Shift state, and stops the native `keylogger.js` listener.

### `createInputLogger([deps])`

Factory for creating an isolated logger instance (useful for testing with mocked `keylogger`, `cmk`, or `fs` dependencies).

## Testing

Run the unit test suite (uses Node's built-in `node:test` runner with mocked native bindings):

```bash
npm test
```

## Known Limitations

- **Windows only**: `control-modifier-keys` depends on Win32 APIs, and `keylogger.js` emits platform-specific key codes without cross-platform Caps Lock lookup.
- **US QWERTY Shift mapping**: `keylogger.js` uses `MapVirtualKeyExA` without full OS dead-key, `AltGr`, or IME composition (`ToUnicodeEx`), so non-US layouts and accented/IME characters cannot be reconstructed with 100% accuracy in JavaScript.
- **Sequential Backspace only**: Statement buffering handles Backspace via `pop()`; mid-line cursor navigation (`ArrowLeft`/`ArrowRight`/`Delete`) and mouse clicks inside text fields cannot be tracked without UI automation/accessibility APIs.
- **Initial/privileged Shift state**: Because `control-modifier-keys` exposes `capslock`, `numlock`, and `scrolllock` (not Shift), Shift held before listening starts or released inside elevated/UAC windows can cause temporary Shift state drift.
- **No active-window filtering**: `keylogger.js` only reports `(key, isKeyUp, keyCode)`, so excluding specific applications or password fields is not possible without an external window-inspection library.

## Project Structure

```text
.
├── LICENSE
├── index.d.ts
├── package.json
├── package-lock.json
├── readme.md
├── src
│   └── app.js
└── test
    └── app.test.js
```

## License

ISC — see [LICENSE](LICENSE).
