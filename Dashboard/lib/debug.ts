export interface DebugLogger {
  (...args: unknown[]): void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  log: (...args: unknown[]) => void;
}

const baseLog = (...args: unknown[]): void => {
  if (process.env.NODE_ENV === "development") {
    console.debug("[HomeControl]", ...args);
  }
};

export const debugLog: DebugLogger = Object.assign(baseLog, {
  warn: (...args: unknown[]) => {
    if (process.env.NODE_ENV === "development") console.warn("[HomeControl]", ...args);
  },
  error: (...args: unknown[]) => {
    console.error("[HomeControl]", ...args);
  },
  info: (...args: unknown[]) => {
    if (process.env.NODE_ENV === "development") console.info("[HomeControl]", ...args);
  },
  log: baseLog,
});
