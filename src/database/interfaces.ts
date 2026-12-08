import { DI } from '@aurelia/kernel';
import type { Database, DatabaseReference, Query, ThenableReference } from 'firebase/database';

export const IFirebaseDatabase = /*@__PURE__*/DI.createInterface<Database>('IFirebaseDatabase');

export interface IRtdbListOptions {
  /** Field injected with the child's key. `false` disables. Defaults to `'key'`. */
  keyField?: string | false;
  /** Named Firebase app to read from. */
  app?: string;
  onError?: (err: Error) => void;
}

export interface ILiveRtdbValue<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  unsubscribe(): void;
  dispose(): void;
}

export interface ILiveRtdbList<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
  unsubscribe(): void;
  dispose(): void;
}

export const IDatabaseService = /*@__PURE__*/DI.createInterface<IDatabaseService>('IDatabaseService');
export interface IDatabaseService {
  getDatabase(appName?: string): Database;
  ref(path?: string, appName?: string): DatabaseReference;
  getValue<T = unknown>(pathOrRef: string | DatabaseReference | Query, appName?: string): Promise<T | null>;
  set<T = unknown>(pathOrRef: string | DatabaseReference, value: T, appName?: string): Promise<void>;
  update(pathOrRef: string | DatabaseReference, values: Record<string, unknown>, appName?: string): Promise<void>;
  push<T = unknown>(pathOrRef: string | DatabaseReference, value?: T, appName?: string): ThenableReference;
  remove(pathOrRef: string | DatabaseReference, appName?: string): Promise<void>;
  liveValue<T = unknown>(pathOrRef: string | DatabaseReference | Query, options?: { app?: string; defaultValue?: T | null; onError?: (err: Error) => void }): ILiveRtdbValue<T>;
  liveList<T = unknown>(pathOrRef: string | DatabaseReference | Query, options?: IRtdbListOptions): ILiveRtdbList<T>;
}
