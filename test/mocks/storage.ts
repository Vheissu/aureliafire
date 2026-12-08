/**
 * Offline `firebase/storage` replacement for
 * `vi.mock('firebase/storage', () => import('./mocks/storage'))`.
 * `uploadBytesResumable` returns task objects whose callbacks are captured in
 * `__uploads` so tests can drive progress, error and completion events.
 */
import { vi } from 'vitest';

export interface MockStorageRef {
  __type: 'storage-ref';
  path: string;
  fullPath: string;
  name: string;
  bucket: string;
}

export interface MockUploadTask {
  snapshot: { ref: MockStorageRef; bytesTransferred: number; totalBytes: number; state: string };
  on: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  /** @internal captured callbacks: [next, error, complete] */
  __callbacks: [(s: unknown) => void, (e: Error) => void, () => void];
}

export const __uploads: MockUploadTask[] = [];

const __storageByApp = new Map<object, object>();
const __refs = new Map<string, MockStorageRef>();

export const getStorage = vi.fn((app: object) => {
  let storage = __storageByApp.get(app);
  if (storage == null) {
    storage = { app, __type: 'storage' };
    __storageByApp.set(app, storage);
  }
  return storage;
});

export const connectStorageEmulator = vi.fn();

export const ref = vi.fn((_storage: unknown, path = ''): MockStorageRef => {
  let r = __refs.get(path);
  if (r == null) {
    r = {
      __type: 'storage-ref',
      path,
      fullPath: path,
      name: path.split('/').filter(Boolean).pop() ?? '',
      bucket: 'mock-bucket',
    };
    __refs.set(path, r);
  }
  return r;
});

export const getDownloadURL = vi.fn(async (r: MockStorageRef) => `https://files.test/${r.path}`);

export const uploadBytesResumable = vi.fn((storageRef: MockStorageRef, _data: unknown, _metadata?: unknown): MockUploadTask => {
  const task = {} as MockUploadTask;
  const callbacks = [] as unknown as MockUploadTask['__callbacks'];
  Object.assign(task, {
    snapshot: { ref: storageRef, bytesTransferred: 0, totalBytes: 0, state: 'running' },
    on: vi.fn((_event: string, next: (s: unknown) => void, error: (e: Error) => void, complete: () => void) => {
      callbacks[0] = next;
      callbacks[1] = error;
      callbacks[2] = complete;
      return () => undefined;
    }),
    pause: vi.fn(() => true),
    resume: vi.fn(() => true),
    cancel: vi.fn(() => true),
    __callbacks: callbacks,
  });
  __uploads.push(task);
  return task;
});

/** Most recently created upload task. */
export function __lastUpload(): MockUploadTask {
  return __uploads[__uploads.length - 1];
}

/** Emit a `state_changed` progress snapshot on a task. */
export function __emitProgress(task: MockUploadTask, bytesTransferred: number, totalBytes: number, state = 'running'): void {
  task.snapshot = { ...task.snapshot, bytesTransferred, totalBytes, state };
  task.__callbacks[0]?.(task.snapshot);
}

export function __emitUploadError(task: MockUploadTask, error: Error): void {
  task.__callbacks[1]?.(error);
}

export function __emitUploadComplete(task: MockUploadTask): void {
  task.__callbacks[2]?.();
}

export const deleteObject = vi.fn(async (_r: MockStorageRef) => undefined);
export const listAll = vi.fn(async (r: MockStorageRef) => ({
  items: [ref(undefined, `${r.path}/file-1.txt`), ref(undefined, `${r.path}/file-2.txt`)],
  prefixes: [],
  nextPageToken: undefined,
}));
export const list = vi.fn(async (r: MockStorageRef) => listAll(r));
export const getBytes = vi.fn(async () => new Uint8Array());
export const uploadBytes = vi.fn(async (r: MockStorageRef) => ({ ref: r, metadata: {} }));

const __mocked = [
  getStorage, connectStorageEmulator, ref, getDownloadURL, uploadBytesResumable,
  deleteObject, listAll, list, getBytes, uploadBytes,
];

export function __reset(): void {
  __uploads.length = 0;
  __storageByApp.clear();
  __refs.clear();
  for (const fn of __mocked) {
    fn.mockClear();
  }
  // mockClear keeps per-test mockImplementation overrides — restore the default
  getDownloadURL.mockImplementation(async (r: MockStorageRef) => `https://files.test/${r.path}`);
}
