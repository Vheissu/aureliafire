import { resolve } from '@aurelia/kernel';
import type { FirebaseApp } from 'firebase/app';
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  onValue,
  push,
  ref,
  remove,
  set,
  update,
  type Database,
  type DatabaseReference,
  type Query,
  type ThenableReference,
  type Unsubscribe,
} from 'firebase/database';
import { IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { resolveEmulatorHostPort } from '../core/utilities';
import type {
  IDatabaseService,
  ILiveRtdbList,
  ILiveRtdbValue,
  IRtdbListOptions,
} from './interfaces';

/** @internal */
export function resolveDatabaseForApp(registry: IFirebaseAppRegistry, appName?: string): Database {
  return registry.getService<Database>('database', appName, (app: FirebaseApp, config: IFirebaseAppConfig) => {
    const database = config.database?.(app) ?? getDatabase(app);
    const emulator = resolveEmulatorHostPort(config.emulators ?? false, 'database');
    if (emulator != null && typeof emulator !== 'string' && !registry.isEmulatorConnected(database)) {
      connectDatabaseEmulator(database, emulator.host, emulator.port);
      registry.markEmulatorConnected(database);
    }
    return database;
  });
}

class LiveRtdbValue<T> implements ILiveRtdbValue<T> {
  public data: T | null;
  public loading = true;
  public error: Error | null = null;

  /** @internal */
  private _unsubscribe: Unsubscribe | null;

  public constructor(
    q: Query,
    defaultValue: T | null | undefined,
    onError: ((err: Error) => void) | undefined,
    registry: IFirebaseAppRegistry,
  ) {
    this.data = defaultValue ?? null;
    this._unsubscribe = onValue(q,
      snapshot => {
        this.data = (snapshot.val() as T | null) ?? defaultValue ?? null;
        this.loading = false;
        this.error = null;
      },
      error => {
        this.error = error;
        this.loading = false;
        onError?.(error);
      },
    );
    registry.trackDisposable(this);
  }

  public unsubscribe(): void {
    this._unsubscribe?.();
    this._unsubscribe = null;
  }

  public dispose(): void {
    this.unsubscribe();
  }
}

class LiveRtdbList<T> implements ILiveRtdbList<T> {
  public data: T[] = [];
  public loading = true;
  public error: Error | null = null;

  /** @internal */
  private _unsubscribe: Unsubscribe | null;

  public constructor(
    q: Query,
    keyField: string | false,
    onError: ((err: Error) => void) | undefined,
    registry: IFirebaseAppRegistry,
  ) {
    this._unsubscribe = onValue(q,
      snapshot => {
        // forEach preserves the server's ordering (priority / key / value).
        const items: T[] = [];
        snapshot.forEach(child => {
          const value = child.val() as T;
          if (typeof keyField === 'string' && value !== null && typeof value === 'object') {
            (value as Record<string, unknown>)[keyField] = child.key;
          }
          items.push(value);
          return false;
        });
        this.data = items;
        this.loading = false;
        this.error = null;
      },
      error => {
        this.error = error;
        this.loading = false;
        onError?.(error);
      },
    );
    registry.trackDisposable(this);
  }

  public unsubscribe(): void {
    this._unsubscribe?.();
    this._unsubscribe = null;
  }

  public dispose(): void {
    this.unsubscribe();
  }
}

export class DatabaseService implements IDatabaseService {
  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
  ) {}

  public getDatabase(appName?: string): Database {
    return resolveDatabaseForApp(this._registry, appName);
  }

  public ref(path?: string, appName?: string): DatabaseReference {
    return ref(this.getDatabase(appName), path);
  }

  public async getValue<T = unknown>(pathOrRef: string | DatabaseReference | Query, appName?: string): Promise<T | null> {
    const snapshot = await get(this._query(pathOrRef, appName));
    return snapshot.exists() ? snapshot.val() as T : null;
  }

  public set<T = unknown>(pathOrRef: string | DatabaseReference, value: T, appName?: string): Promise<void> {
    return set(this._ref(pathOrRef, appName), value);
  }

  public update(pathOrRef: string | DatabaseReference, values: Record<string, unknown>, appName?: string): Promise<void> {
    return update(this._ref(pathOrRef, appName), values);
  }

  public push<T = unknown>(pathOrRef: string | DatabaseReference, value?: T, appName?: string): ThenableReference {
    return push(this._ref(pathOrRef, appName), value);
  }

  public remove(pathOrRef: string | DatabaseReference, appName?: string): Promise<void> {
    return remove(this._ref(pathOrRef, appName));
  }

  public liveValue<T = unknown>(
    pathOrRef: string | DatabaseReference | Query,
    options?: { app?: string; defaultValue?: T | null; onError?: (err: Error) => void },
  ): ILiveRtdbValue<T> {
    return new LiveRtdbValue<T>(this._query(pathOrRef, options?.app), options?.defaultValue, options?.onError, this._registry);
  }

  public liveList<T = unknown>(
    pathOrRef: string | DatabaseReference | Query,
    options?: IRtdbListOptions,
  ): ILiveRtdbList<T> {
    return new LiveRtdbList<T>(this._query(pathOrRef, options?.app), options?.keyField ?? 'key', options?.onError, this._registry);
  }

  /** @internal */
  private _ref(pathOrRef: string | DatabaseReference, appName?: string): DatabaseReference {
    return typeof pathOrRef === 'string' ? this.ref(pathOrRef, appName) : pathOrRef;
  }

  /** @internal */
  private _query(pathOrRef: string | DatabaseReference | Query, appName?: string): Query {
    return typeof pathOrRef === 'string' ? this.ref(pathOrRef, appName) : pathOrRef;
  }
}
