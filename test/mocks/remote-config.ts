/**
 * Offline `firebase/remote-config` replacement for
 * `vi.mock('firebase/remote-config', () => import('./mocks/remote-config'))`.
 * Seed values with `__setValue(key, ...)`; `fetchAndActivate` resolves `true`
 * so the service notifies its subscribers, which re-read `__values`.
 */
import { vi } from 'vitest';

export interface MockValue {
  asString: () => string;
  asNumber: () => number;
  asBoolean: () => boolean;
  asValue: () => unknown;
  getSource: () => string;
}

export const __values = new Map<string, MockValue>();

const __rcByApp = new Map<object, object>();

export const getRemoteConfig = vi.fn((app: object) => {
  let rc = __rcByApp.get(app);
  if (rc == null) {
    rc = { app, __type: 'remote-config', settings: {}, defaultConfig: {} };
    __rcByApp.set(app, rc);
  }
  return rc;
});

function valueOf(raw: { asString: () => string; asNumber: () => number; asBoolean: () => boolean }): MockValue {
  return {
    asString: raw.asString,
    asNumber: raw.asNumber,
    asBoolean: raw.asBoolean,
    asValue: raw.asString,
    getSource: () => 'remote',
  };
}

export function __setValue(key: string, value: string | number | boolean): void {
  __values.set(key, valueOf({
    asString: () => String(value),
    asNumber: () => Number(value),
    asBoolean: () => value === true || value === 'true',
  }));
}

const emptyValue: MockValue = valueOf({ asString: () => '', asNumber: () => 0, asBoolean: () => false });

export const getValue = vi.fn((_rc: object, key: string) => __values.get(key) ?? emptyValue);
export const getString = vi.fn((rc: object, key: string) => getValue(rc, key).asString());
export const getNumber = vi.fn((rc: object, key: string) => getValue(rc, key).asNumber());
export const getBoolean = vi.fn((rc: object, key: string) => getValue(rc, key).asBoolean());
export const getAll = vi.fn((_rc: object) => Object.fromEntries(__values));
export const fetchAndActivate = vi.fn(async (_rc: object) => true);
export const fetchConfig = vi.fn(async (_rc: object) => undefined);
export const activate = vi.fn(async (_rc: object) => true);
export const ensureInitialized = vi.fn(async (_rc: object) => undefined);

const __mocked = [
  getRemoteConfig, getValue, getString, getNumber, getBoolean, getAll,
  fetchAndActivate, fetchConfig, activate, ensureInitialized,
];

export function __reset(): void {
  __values.clear();
  __rcByApp.clear();
  for (const fn of __mocked) {
    fn.mockClear();
  }
  fetchAndActivate.mockImplementation(async () => true);
}
