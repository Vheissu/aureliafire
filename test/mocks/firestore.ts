/**
 * Offline `firebase/firestore` replacement for `vi.mock('firebase/firestore', () => import('./mocks/firestore'))`.
 * Refs are canonical per path; `onSnapshot` listeners register here so tests
 * can emit snapshots and inspect unsubscriptions deterministically.
 */
import { vi } from 'vitest';

export interface MockListener {
  target: MockRef;
  next: (snapshot: unknown) => void;
  error: (error: Error) => void;
  unsubscribe: ReturnType<typeof vi.fn>;
}

export interface MockRef {
  type: 'document' | 'collection' | 'query';
  path: string;
  id?: string;
  constraints?: unknown[];
  converter?: unknown;
  withConverter: ReturnType<typeof vi.fn>;
}

export const __listeners: MockListener[] = [];
/** path -> doc data (doc paths) or array of {id,data} (collection paths). */
export const __store = new Map<string, unknown>();

const __refs = new Map<string, MockRef>();
const __firestoreByApp = new Map<object, object>();

function attachWithConverter(ref: MockRef): MockRef {
  ref.withConverter = vi.fn((converter: unknown): MockRef => ({
    ...ref,
    converter,
    withConverter: ref.withConverter,
  }));
  return ref;
}

export function docRef(path: string): MockRef {
  const key = `d:${path}`;
  let ref = __refs.get(key);
  if (ref == null) {
    ref = attachWithConverter({
      type: 'document',
      path,
      id: path.split('/').filter(Boolean).pop(),
    } as MockRef);
    __refs.set(key, ref);
  }
  return ref;
}

export function collectionRef(path: string): MockRef {
  const key = `c:${path}`;
  let ref = __refs.get(key);
  if (ref == null) {
    ref = attachWithConverter({ type: 'collection', path } as MockRef);
    __refs.set(key, ref);
  }
  return ref;
}

function joinPath(parent: { path?: string } | undefined, segments: string[]): string {
  const base = parent != null && typeof parent === 'object' && typeof parent.path === 'string' ? parent.path : '';
  return [base, ...segments].filter(Boolean).join('/');
}

export const getFirestore = vi.fn((app: object) => {
  let fs = __firestoreByApp.get(app);
  if (fs == null) {
    fs = { app, __type: 'firestore' };
    __firestoreByApp.set(app, fs);
  }
  return fs;
});

export const connectFirestoreEmulator = vi.fn();

export const doc = vi.fn((parent: { path?: string }, ...segments: string[]) => docRef(joinPath(parent, segments)));
export const collection = vi.fn((parent: { path?: string }, ...segments: string[]) => collectionRef(joinPath(parent, segments)));
export const query = vi.fn((ref: MockRef, ...constraints: unknown[]): MockRef => attachWithConverter({
  type: 'query',
  path: ref.path,
  constraints,
  converter: ref.converter,
} as MockRef));

const constraint = (name: string) => vi.fn((...args: unknown[]) => ({ __constraint: name, args }));
export const where = constraint('where');
export const orderBy = constraint('orderBy');
export const limit = constraint('limit');
export const limitToLast = constraint('limitToLast');
export const startAfter = constraint('startAfter');
export const startAt = constraint('startAt');
export const endBefore = constraint('endBefore');
export const endAt = constraint('endAt');

export const onSnapshot = vi.fn((target: MockRef, next: MockListener['next'], error: MockListener['error']) => {
  const listener = {} as MockListener;
  const unsubscribe = vi.fn(() => {
    const idx = __listeners.indexOf(listener);
    if (idx >= 0) {
      __listeners.splice(idx, 1);
    }
  });
  Object.assign(listener, { target, next, error, unsubscribe });
  __listeners.push(listener);
  return unsubscribe;
});

export interface MockDocSnap {
  id: string;
  ref: MockRef;
  exists: () => boolean;
  data: () => unknown;
}

export function docSnap(path: string, data: unknown): MockDocSnap {
  const ref = docRef(path);
  const snap: MockDocSnap = {
    id: ref.id ?? path,
    ref,
    exists: () => data !== undefined,
    data: () => data,
  };
  return snap;
}

export function querySnap(path: string, entries: { id?: string; data: unknown }[]): {
  docs: MockDocSnap[];
  size: number;
  empty: boolean;
} {
  const docs = entries.map((entry, i) => docSnap(`${path}/${entry.id ?? `doc${i}`}`, entry.data));
  return { docs, size: docs.length, empty: docs.length === 0 };
}

function listenersFor(path: string, kind: 'document' | 'collection'): MockListener[] {
  return [...__listeners].filter(l => l.target.path === path
    && (kind === 'document' ? l.target.type === 'document' : l.target.type !== 'document'));
}

/** Push a document snapshot (or a missing doc when `data` is undefined) to listeners on `path`. */
export function emitDoc(path: string, data: unknown): void {
  if (data === undefined) {
    __store.delete(path);
  } else {
    __store.set(path, data);
  }
  for (const l of listenersFor(path, 'document')) {
    l.next(docSnap(path, data));
  }
}

/** Push a query/collection snapshot to listeners on `path`. */
export function emitCollection(path: string, entries: { id?: string; data: unknown }[]): void {
  __store.set(path, entries);
  for (const l of listenersFor(path, 'collection')) {
    l.next(querySnap(path, entries));
  }
}

export function emitError(path: string, error: Error): void {
  for (const l of [...__listeners].filter(l => l.target.path === path)) {
    l.error(error);
  }
}

export const getDoc = vi.fn(async (ref: MockRef) => docSnap(ref.path, __store.get(ref.path)));
export const getDocs = vi.fn(async (q: MockRef) => querySnap(q.path, (__store.get(q.path) as { id?: string; data: unknown }[] | undefined) ?? []));

let __autoId = 0;
export const addDoc = vi.fn(async (col: MockRef, data: unknown) => {
  const ref = docRef(`${col.path}/auto-${++__autoId}`);
  __store.set(ref.path, data);
  return ref;
});
export const setDoc = vi.fn(async (ref: MockRef, data: unknown) => { __store.set(ref.path, data); });
export const updateDoc = vi.fn(async (ref: MockRef, data: unknown) => {
  __store.set(ref.path, { ...(__store.get(ref.path) as object ?? {}), ...(data as object) });
});
export const deleteDoc = vi.fn(async (ref: MockRef) => { __store.delete(ref.path); });

export class Timestamp {
  public constructor(
    public readonly seconds: number,
    public readonly nanoseconds: number,
  ) {}
  public toDate(): Date {
    return new Date(this.seconds * 1000 + this.nanoseconds / 1e6);
  }
  public static now(): Timestamp {
    return Timestamp.fromDate(new Date());
  }
  public static fromDate(date: Date): Timestamp {
    const ms = date.getTime();
    return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6);
  }
  public static fromMillis(ms: number): Timestamp {
    return Timestamp.fromDate(new Date(ms));
  }
}

const __mocked = [
  getFirestore, connectFirestoreEmulator, doc, collection, query, onSnapshot,
  getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  where, orderBy, limit, limitToLast, startAfter, startAt, endBefore, endAt,
];

export function __reset(): void {
  __listeners.length = 0;
  __store.clear();
  __refs.clear();
  __firestoreByApp.clear();
  __autoId = 0;
  for (const fn of __mocked) {
    fn.mockClear();
  }
  // mockClear keeps per-test mockImplementation overrides — restore defaults
  getDoc.mockImplementation(async (ref: MockRef) => docSnap(ref.path, __store.get(ref.path)));
  getDocs.mockImplementation(async (q: MockRef) => querySnap(q.path, (__store.get(q.path) as { id?: string; data: unknown }[] | undefined) ?? []));
}
