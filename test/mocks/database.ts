/**
 * Offline `firebase/database` replacement for
 * `vi.mock('firebase/database', () => import('./mocks/database'))`.
 */
import { vi } from 'vitest';

export interface MockRtdbRef {
  __type: 'rtdb-ref' | 'rtdb-query';
  path: string;
  key: string;
  constraints?: unknown[];
}

interface MockListener {
  path: string;
  next: (snapshot: unknown) => void;
  error: (error: Error) => void;
  unsubscribe: ReturnType<typeof vi.fn>;
}

export const __listeners: MockListener[] = [];
export const __store = new Map<string, unknown>();

const __dbByApp = new Map<object, object>();
const __refs = new Map<string, MockRtdbRef>();

export const getDatabase = vi.fn((app: object) => {
  let db = __dbByApp.get(app);
  if (db == null) {
    db = { app, __type: 'database' };
    __dbByApp.set(app, db);
  }
  return db;
});

export const connectDatabaseEmulator = vi.fn();

export const ref = vi.fn((_db: unknown, path = ''): MockRtdbRef => {
  let r = __refs.get(path);
  if (r == null) {
    r = {
      __type: 'rtdb-ref',
      path,
      key: path.split('/').filter(Boolean).pop() ?? '',
    };
    __refs.set(path, r);
  }
  return r;
});

export const query = vi.fn((r: MockRtdbRef, ...constraints: unknown[]): MockRtdbRef => ({
  ...r,
  __type: 'rtdb-query',
  constraints,
}));
export const orderByChild = vi.fn((key: string) => ({ __constraint: 'orderByChild', key }));
export const orderByKey = vi.fn(() => ({ __constraint: 'orderByKey' }));
export const orderByValue = vi.fn(() => ({ __constraint: 'orderByValue' }));
export const equalTo = vi.fn((value: unknown) => ({ __constraint: 'equalTo', value }));
export const limitToFirst = vi.fn((n: number) => ({ __constraint: 'limitToFirst', n }));
export const limitToLast = vi.fn((n: number) => ({ __constraint: 'limitToLast', n }));

export const onValue = vi.fn((q: MockRtdbRef, next: MockListener['next'], error: MockListener['error']) => {
  const listener = {} as MockListener;
  const unsubscribe = vi.fn(() => {
    const idx = __listeners.indexOf(listener);
    if (idx >= 0) {
      __listeners.splice(idx, 1);
    }
  });
  Object.assign(listener, { path: q.path, next, error, unsubscribe });
  __listeners.push(listener);
  return unsubscribe;
});

export interface MockDataSnapshot {
  key: string;
  exists: () => boolean;
  val: () => unknown;
  forEach: (cb: (child: MockDataSnapshot) => boolean | void) => void;
}

function clone(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  return JSON.parse(JSON.stringify(value)) as unknown;
}

export function dataSnap(path: string, value: unknown): MockDataSnapshot {
  const children = value !== null && typeof value === 'object'
    ? Object.entries(value as Record<string, unknown>)
    : [];
  const snap: MockDataSnapshot = {
    key: path.split('/').filter(Boolean).pop() ?? '',
    exists: () => value !== null && value !== undefined,
    // a fresh object per call, like the SDK, so key injection on one
    // subscriber's result cannot leak into another's
    val: () => clone(value),
    forEach(cb) {
      for (const [key, child] of children) {
        if (cb(dataSnap(`${path}/${key}`, child)) === true) {
          break;
        }
      }
    },
  };
  return snap;
}

/** Push a value snapshot to every `onValue` listener on `path`. */
export function emitValue(path: string, value: unknown): void {
  if (value === undefined) {
    __store.delete(path);
  } else {
    __store.set(path, value);
  }
  for (const l of [...__listeners].filter(l => l.path === path)) {
    l.next(dataSnap(path, value));
  }
}

/** Push a list snapshot: `entries` is an ordered `[key, value]` list. */
export function emitList(path: string, entries: [string, unknown][]): void {
  emitValue(path, Object.fromEntries(entries));
}

export function emitError(path: string, error: Error): void {
  for (const l of [...__listeners].filter(l => l.path === path)) {
    l.error(error);
  }
}

export const get = vi.fn(async (q: MockRtdbRef) => dataSnap(q.path, __store.get(q.path) ?? null));
export const set = vi.fn(async (r: MockRtdbRef, value: unknown) => { __store.set(r.path, value); });
export const update = vi.fn(async (r: MockRtdbRef, values: Record<string, unknown>) => {
  __store.set(r.path, { ...(__store.get(r.path) as object ?? {}), ...values });
});
export const remove = vi.fn(async (r: MockRtdbRef) => { __store.delete(r.path); });

let __pushId = 0;
export const push = vi.fn((r: MockRtdbRef, value?: unknown) => {
  const key = `-mock-push-${++__pushId}`;
  const childRef = { ...ref(undefined, `${r.path}/${key}`), __thenable: true };
  if (value !== undefined) {
    __store.set(childRef.path, value);
  }
  return Object.assign(Promise.resolve(childRef), childRef);
});

const __mocked = [
  getDatabase, connectDatabaseEmulator, ref, onValue, get, set, update, remove, push,
  query, orderByChild, orderByKey, orderByValue, equalTo, limitToFirst, limitToLast,
];

export function __reset(): void {
  __listeners.length = 0;
  __store.clear();
  __dbByApp.clear();
  __refs.clear();
  __pushId = 0;
  for (const fn of __mocked) {
    fn.mockClear();
  }
}
