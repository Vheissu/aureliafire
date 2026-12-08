/**
 * Offline `firebase/functions` replacement for
 * `vi.mock('firebase/functions', () => import('./mocks/functions'))`.
 * Register responses with `__onCall(name, handler)`; unhandled functions
 * resolve to `{ data: null }`.
 */
import { vi } from 'vitest';

const __functionsByKey = new Map<string, object>();
const __handlers = new Map<string, (data: unknown) => unknown>();
export const __callLog: { name: string; data: unknown }[] = [];

export const getFunctions = vi.fn((app: object, regionOrCustomDomain?: string) => {
  const key = `${(app as { name?: string }).name ?? 'app'}:${regionOrCustomDomain ?? 'default'}`;
  let functions = __functionsByKey.get(key);
  if (functions == null) {
    functions = { app, regionOrCustomDomain, __type: 'functions' };
    __functionsByKey.set(key, functions);
  }
  return functions;
});

export const connectFunctionsEmulator = vi.fn();

/** Set (or clear with `undefined`) the handler for a callable's result. */
export function __onCall(name: string, handler: ((data: unknown) => unknown) | undefined): void {
  if (handler == null) {
    __handlers.delete(name);
  } else {
    __handlers.set(name, handler);
  }
}

export const httpsCallable = vi.fn((_functions: object, name: string, _options?: unknown) => {
  return async (data?: unknown) => {
    __callLog.push({ name, data });
    return { data: await __handlers.get(name)?.(data) ?? null };
  };
});

export const httpsCallableFromURL = vi.fn((_functions: object, url: string, _options?: unknown) => {
  return async (data?: unknown) => {
    __callLog.push({ name: url, data });
    return { data: await __handlers.get(url)?.(data) ?? null };
  };
});

const __mocked = [getFunctions, connectFunctionsEmulator, httpsCallable, httpsCallableFromURL];

export function __reset(): void {
  __functionsByKey.clear();
  __handlers.clear();
  __callLog.length = 0;
  for (const fn of __mocked) {
    fn.mockClear();
  }
}
