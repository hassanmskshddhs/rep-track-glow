import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Last-resort crash plumbing.
 *
 * A release build has no red box: an uncaught JS error takes the whole app down
 * and the user only sees it close. This keeps the error, tells whoever is
 * listening, and stops a single bad handler from closing the app.
 */
export type CrashRecord = { message: string; stack?: string; at: number };

const KEY = "ironlog:last-crash";

let last: CrashRecord | null = null;
let listeners = new Set<(c: CrashRecord) => void>();
let count = 0;
let windowStart = 0;

export function getLastCrash(): CrashRecord | null {
  return last;
}

export function subscribeCrash(fn: (c: CrashRecord) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function reportCrash(error: unknown): CrashRecord {
  const err = error instanceof Error ? error : new Error(String(error));
  const record: CrashRecord = {
    message: err.message || "Unknown error",
    stack: typeof err.stack === "string" ? err.stack.slice(0, 4000) : undefined,
    at: Date.now(),
  };
  last = record;
  AsyncStorage.setItem(KEY, JSON.stringify(record)).catch(() => {});
  listeners.forEach((fn) => {
    try {
      fn(record);
    } catch {
      /* a listener must never make things worse */
    }
  });
  return record;
}

export async function readStoredCrash(): Promise<CrashRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CrashRecord;
  } catch {
    return null;
  }
}

export async function clearStoredCrash(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}

/**
 * Take over the global JS error handler. Errors are recorded and swallowed so a
 * single bad tap cannot close the app; if they keep coming (a broken render
 * loop) the default handler takes over and the process restarts as before.
 */
export function installCrashHandler(): void {
  const g = globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler?: () => (e: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (fn: (e: unknown, isFatal?: boolean) => void) => void;
    };
  };
  const utils = g.ErrorUtils;
  if (!utils || typeof utils.setGlobalHandler !== "function") return;
  const previous = typeof utils.getGlobalHandler === "function" ? utils.getGlobalHandler() : null;

  utils.setGlobalHandler((error, isFatal) => {
    const now = Date.now();
    if (now - windowStart > 10000) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    reportCrash(error);
    if (count > 12 && previous) {
      previous(error, isFatal);
    }
  });
}
