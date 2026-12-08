import { resolve } from '@aurelia/kernel';
import type { FirebaseApp } from 'firebase/app';
import {
  connectStorageEmulator,
  deleteObject,
  getDownloadURL,
  getStorage,
  listAll,
  ref,
  uploadBytesResumable,
  type FirebaseStorage,
  type ListResult,
  type StorageReference,
  type TaskState,
  type UploadMetadata,
  type UploadTaskSnapshot,
} from 'firebase/storage';
import { IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { resolveEmulatorHostPort } from '../core/utilities';
import type { IStorageService, IUploadTaskState } from './interfaces';

/** @internal */
export function resolveStorageForApp(registry: IFirebaseAppRegistry, appName?: string): FirebaseStorage {
  return registry.getService<FirebaseStorage>('storage', appName, (app: FirebaseApp, config: IFirebaseAppConfig) => {
    const storage = config.storage?.(app) ?? getStorage(app);
    const emulator = resolveEmulatorHostPort(config.emulators ?? false, 'storage');
    if (emulator != null && typeof emulator !== 'string' && !registry.isEmulatorConnected(storage)) {
      connectStorageEmulator(storage, emulator.host, emulator.port);
      registry.markEmulatorConnected(storage);
    }
    return storage;
  });
}

class UploadTaskState implements IUploadTaskState {
  public progress = 0;
  public bytesTransferred = 0;
  public totalBytes = 0;
  public state: TaskState | 'idle' | 'error' = 'idle';
  public downloadURL: string | null = null;
  public error: Error | null = null;
  public snapshot: UploadTaskSnapshot | null = null;

  public readonly promise: Promise<string>;

  /** @internal */
  private _resolvePromise!: (url: string) => void;
  /** @internal */
  private _rejectPromise!: (error: Error) => void;

  public constructor(
    ref: StorageReference,
    data: Blob | Uint8Array | ArrayBuffer,
    metadata?: UploadMetadata,
  ) {
    this.promise = new Promise<string>((resolvePromise, rejectPromise) => {
      this._resolvePromise = resolvePromise;
      this._rejectPromise = rejectPromise;
    });
    // An unhandled rejection must not surface for callers that only watch state.
    this.promise.catch(() => void 0);

    const task = uploadBytesResumable(ref, data, metadata);
    this._task = task;
    task.on('state_changed',
      snapshot => {
        this.snapshot = snapshot;
        this.bytesTransferred = snapshot.bytesTransferred;
        this.totalBytes = snapshot.totalBytes;
        this.progress = snapshot.totalBytes === 0 ? 0 : (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        this.state = snapshot.state;
      },
      error => {
        this.error = error;
        this.state = 'error';
        this._rejectPromise(error);
      },
      () => {
        void getDownloadURL(task.snapshot.ref).then(url => {
          this.downloadURL = url;
          this._resolvePromise(url);
        }, (error: Error) => {
          this.error = error;
          this.state = 'error';
          this._rejectPromise(error);
        });
      },
    );
  }

  /** @internal */
  private _task!: ReturnType<typeof uploadBytesResumable>;

  public pause(): boolean {
    return this._task.pause();
  }

  public resume(): boolean {
    return this._task.resume();
  }

  public cancel(): boolean {
    return this._task.cancel();
  }
}

export class StorageService implements IStorageService {
  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
  ) {}

  public getStorage(appName?: string): FirebaseStorage {
    return resolveStorageForApp(this._registry, appName);
  }

  public ref(path?: string, appName?: string): StorageReference {
    return ref(this.getStorage(appName), path);
  }

  public getDownloadURL(pathOrRef: string | StorageReference, appName?: string): Promise<string> {
    return getDownloadURL(this._ref(pathOrRef, appName));
  }

  public upload(
    pathOrRef: string | StorageReference,
    data: Blob | Uint8Array | ArrayBuffer,
    metadata?: UploadMetadata,
    appName?: string,
  ): IUploadTaskState {
    return new UploadTaskState(this._ref(pathOrRef, appName), data, metadata);
  }

  public delete(pathOrRef: string | StorageReference, appName?: string): Promise<void> {
    return deleteObject(this._ref(pathOrRef, appName));
  }

  public listAll(pathOrRef: string | StorageReference, appName?: string): Promise<ListResult> {
    return listAll(this._ref(pathOrRef, appName));
  }

  /** @internal */
  private _ref(pathOrRef: string | StorageReference, appName?: string): StorageReference {
    return typeof pathOrRef === 'string' ? this.ref(pathOrRef, appName) : pathOrRef;
  }
}
