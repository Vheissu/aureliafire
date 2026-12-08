import { DI } from '@aurelia/kernel';
import type {
  FirebaseStorage,
  ListResult,
  StorageReference,
  TaskState,
  UploadMetadata,
  UploadTaskSnapshot,
} from 'firebase/storage';

export const IFirebaseStorage = /*@__PURE__*/DI.createInterface<FirebaseStorage>('IFirebaseStorage');

export interface IUploadTaskState {
  /** 0–100 */
  progress: number;
  bytesTransferred: number;
  totalBytes: number;
  state: TaskState | 'idle' | 'error';
  downloadURL: string | null;
  error: Error | null;
  snapshot: UploadTaskSnapshot | null;
  /** Resolves to the download URL once the upload completes. */
  readonly promise: Promise<string>;
  pause(): boolean;
  resume(): boolean;
  cancel(): boolean;
}

export const IStorageService = /*@__PURE__*/DI.createInterface<IStorageService>('IStorageService');
export interface IStorageService {
  getStorage(appName?: string): FirebaseStorage;
  ref(path?: string, appName?: string): StorageReference;
  getDownloadURL(pathOrRef: string | StorageReference, appName?: string): Promise<string>;
  upload(pathOrRef: string | StorageReference, data: Blob | Uint8Array | ArrayBuffer, metadata?: UploadMetadata, appName?: string): IUploadTaskState;
  delete(pathOrRef: string | StorageReference, appName?: string): Promise<void>;
  listAll(pathOrRef: string | StorageReference, appName?: string): Promise<ListResult>;
}
