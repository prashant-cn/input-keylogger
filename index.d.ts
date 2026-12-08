export interface KeyEvent {
  key: string;
  keyCode: number;
  isKeyUp: boolean;
}

export interface LoggerOptions {
  /** Custom Shift mapping overriding DEFAULT_SHIFT_MAP. */
  shiftMap?: Record<string, string>;
  /** Set to false to require explicit user consent before starting. */
  consent?: boolean;
  /** Optional handler invoked when a subscriber callback or file write throws. */
  onError?: (error: unknown) => void;
}

export interface StatementLoggerOptions extends LoggerOptions {
  /** Virtual-key codes ignored during statement buffering. */
  specialKeys?: readonly number[];
}

export interface FileLoggerOptions extends StatementLoggerOptions {
  /** Line ending appended after each statement (defaults to "\n"). */
  eol?: string;
}

export type UnsubscribeFn = () => void;

export interface FileLoggerStopFn extends UnsubscribeFn {
  /** Resolves once all queued file appends have completed. */
  flush: () => Promise<void>;
}

export interface InputLogger {
  logEverything(
    callback: (event: KeyEvent) => void,
    options?: LoggerOptions
  ): UnsubscribeFn;
  logStatements(
    callback: (statement: string) => void,
    options?: StatementLoggerOptions
  ): UnsubscribeFn;
  logToFile(
    fileName: string,
    options?: FileLoggerOptions
  ): FileLoggerStopFn;
  stop(): void;
}

export interface InputLoggerDeps {
  keylogger?: {
    start: (callback: (key: string, isKeyUp: boolean, keyCode: number) => void) => void;
    stop: () => void;
  };
  cmk?: {
    getModifierState: (key: 'capslock' | 'numlock' | 'scrolllock') => boolean;
  };
  fs?: typeof import('fs');
}

export const DEFAULT_SHIFT_MAP: Readonly<Record<string, string>>;
export const DEFAULT_SPECIAL_KEYS: readonly number[];

export function sanitizeKey(
  key: string,
  isShiftActive: boolean,
  capsLockState: boolean,
  shiftMap?: Record<string, string>
): string;

export function createInputLogger(deps?: InputLoggerDeps): InputLogger;
export function logEverything(
  callback: (event: KeyEvent) => void,
  options?: LoggerOptions
): UnsubscribeFn;
export function logStatements(
  callback: (statement: string) => void,
  options?: StatementLoggerOptions
): UnsubscribeFn;
export function logToFile(
  fileName: string,
  options?: FileLoggerOptions
): FileLoggerStopFn;
export function stop(): void;
