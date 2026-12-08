# Input Keylogger (`@prashant_cn/input-keylogger`)

A lightweight Node.js wrapper around [`keylogger.js`](https://github.com/aabuhijleh/keylogger.js) and [`control-modifier-keys`](https://github.com/VanBerlo/control-modifier-keys) for capturing global keyboard input events, reconstructing typed statements, and appending input to a local file.

> **Responsible Use Notice:** Only run keyboard-monitoring software on systems you own or where users have been explicitly informed and given consent.

## Features

- **Per-key event streaming (`logEverything`)**: Invokes a callback with sanitized key values, key codes, and key-up state.
- **Line/statement buffering (`logStatements`)**: Accumulates keystrokes (handling Shift, Spaces, and Backspace while filtering non-printable special keys) and emits the buffered string on Enter.
- **File logging (`logToFile`)**: Buffers keystrokes and appends captured text to a specified local file on Enter.

## Requirements & Platform Support

- **Node.js** with native addon build support (`node-gyp` and C++ build tools, required by `keylogger.js` and `control-modifier-keys`).
- **Windows**: Although `package.json` lists `macos` in its keywords and `keylogger.js` supports Windows and macOS, `control-modifier-keys` calls Windows APIs (`<windows.h>` / `GetKeyState`), so this package currently targets **Windows**.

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
inputLogger.logEverything(({ key, keyCode, isKeyUp }) => {
  console.log({ key, keyCode, isKeyUp });
});

// 2. Listen to completed lines (submitted on Enter)
inputLogger.logStatements((statement) => {
  console.log('Statement:', statement);
});

// 3. Append captured input to a local file
inputLogger.logToFile('keystrokes.log');
```

> **Note:** All three functions currently share module-level state (`word` and `shift`) and register listeners via `keylogger.start(...)`. Avoid calling multiple logger functions concurrently in the same process.

## API Reference

### `logEverything(callback)`

Starts listening for global keyboard events and invokes `callback` on key release (`isKeyUp === true`), excluding Shift key releases (`keyCode` `160` and `161`).

- `callback({ key, keyCode, isKeyUp })`:
  - `key` (`string`): Key value adjusted for Shift symbols and Caps Lock state.
  - `keyCode` (`number`): Numeric virtual key code from `keylogger.js`.
  - `isKeyUp` (`boolean`): Always `true` when passed to `callback`.

### `logStatements(callback)`

Buffers printable keystrokes into an in-memory array, supports Backspace (`keyCode === 8`), Space (`keyCode === 32`), and ignores navigation/media/function keys listed in `specialKeys`. When Enter (`keyCode === 13`) is detected with a non-empty buffer, the buffer is reset and `callback(statement)` is called.

- `callback(statement)`:
  - `statement` (`string`): The joined string captured before Enter.

### `logToFile(fileName)`

Sanitizes key events using `keySanitization` and appends the buffered string to `fileName` synchronously (`fs.appendFileSync`) when `keyCode === 13` is received.

- `fileName` (`string`): Path to the output file.

## Project Structure

```text
.
├── package.json
├── package-lock.json
├── readme.md
└── src
    └── app.js
```

## License

ISC
