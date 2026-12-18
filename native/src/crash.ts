// Preserve the native handler for errors a mounted boundary cannot present.
type Handler = (error: Error, fatal?: boolean) => void;
type ErrorUtils = { getGlobalHandler(): Handler; setGlobalHandler(handler: Handler): void };
const observers = new Set<(error: Error) => void>();
let installed = false;
export function reportCrash(error: Error) {
  for (const notify of observers) notify(error);
}
export function subscribeCrash(notify: (error: Error) => void) {
  observers.add(notify);
  return () => {
    observers.delete(notify);
  };
}
export function installCrashHandler() {
  const utils = (globalThis as typeof globalThis & { ErrorUtils?: ErrorUtils }).ErrorUtils;
  if (installed || !utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, fatal) => {
    try {
      reportCrash(error);
    } finally {
      previous(error, fatal);
    }
  });
  installed = true;
}
