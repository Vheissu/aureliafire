import { resolve } from '@aurelia/kernel';
import type { FirebaseApp } from 'firebase/app';
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type FirestoreDataConverter,
  type Query,
  type QuerySnapshot,
  type SetOptions,
  type Unsubscribe,
  type UpdateData,
  type WithFieldValue,
} from 'firebase/firestore';
import { IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { resolveEmulatorHostPort } from '../core/utilities';
import type {
  IFirestoreCollectionOptions,
  IFirestoreReadOptions,
  IFirestoreService,
  ILiveCollection,
  ILiveDoc,
} from './interfaces';

/** @internal */
export function resolveFirestoreForApp(registry: IFirebaseAppRegistry, appName?: string): Firestore {
  return registry.getService<Firestore>('firestore', appName, (app: FirebaseApp, config: IFirebaseAppConfig) => {
    const firestore = config.firestore?.(app) ?? getFirestore(app);
    const emulator = resolveEmulatorHostPort(config.emulators ?? false, 'firestore');
    if (emulator != null && typeof emulator !== 'string' && !registry.isEmulatorConnected(firestore)) {
      connectFirestoreEmulator(firestore, emulator.host, emulator.port);
      registry.markEmulatorConnected(firestore);
    }
    return firestore;
  });
}

/**
 * Maps a document snapshot to its data, injecting `snapshot.id` under
 * `idField` and `snapshot.ref` under `refField` when requested. Class
 * instances produced by converters are patched in place so their prototype
 * survives; plain objects are copied.
 */
export function mapDocSnapshot<T>(
  snapshot: DocumentSnapshot<T>,
  idField?: string | false,
  refField?: string | false,
): T {
  const data = snapshot.data();
  if (data == null || typeof data !== 'object' || (typeof idField !== 'string' && typeof refField !== 'string')) {
    return data as T;
  }
  const result: Record<string, unknown> = Object.getPrototypeOf(data) === Object.prototype
    ? { ...(data as Record<string, unknown>) }
    : data as unknown as Record<string, unknown>;
  if (typeof idField === 'string') {
    result[idField] = snapshot.id;
  }
  if (typeof refField === 'string') {
    result[refField] = snapshot.ref;
  }
  return result as T;
}

class LiveDoc<T> implements ILiveDoc<T> {
  public data: T | null;
  public loading = true;
  public error: Error | null = null;
  public exists = false;
  public snapshot: DocumentSnapshot<T> | null = null;

  /** @internal */
  private _unsubscribe: Unsubscribe | null;

  public constructor(
    ref: DocumentReference<T>,
    idField: string | false,
    refField: string | false | undefined,
    options: IFirestoreReadOptions<T> | undefined,
    registry: IFirebaseAppRegistry,
  ) {
    this.data = options?.defaultValue ?? null;
    this._unsubscribe = onSnapshot(ref,
      snapshot => {
        this.snapshot = snapshot;
        this.exists = snapshot.exists();
        this.data = snapshot.exists()
          ? mapDocSnapshot(snapshot, idField, refField)
          : options?.defaultValue ?? null;
        this.loading = false;
        this.error = null;
      },
      error => {
        this.error = error;
        this.loading = false;
        options?.onError?.(error);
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

class LiveCollection<T> implements ILiveCollection<T> {
  public data: T[];
  public loading = true;
  public error: Error | null = null;
  public empty = true;
  public size = 0;
  public snapshot: QuerySnapshot<T> | null = null;

  /** @internal */
  private _unsubscribe: Unsubscribe | null;

  public constructor(
    q: Query<T>,
    idField: string | false,
    refField: string | false | undefined,
    options: IFirestoreCollectionOptions<T> | undefined,
    registry: IFirebaseAppRegistry,
  ) {
    this.data = options?.defaultValue ?? [];
    this._unsubscribe = onSnapshot(q,
      snapshot => {
        this.snapshot = snapshot;
        this.size = snapshot.size;
        this.empty = snapshot.empty;
        this.data = snapshot.docs.map(d => mapDocSnapshot(d, idField, refField));
        this.loading = false;
        this.error = null;
      },
      error => {
        this.error = error;
        this.loading = false;
        options?.onError?.(error);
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

export class FirestoreService implements IFirestoreService {
  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
  ) {}

  public getFirestore(appName?: string): Firestore {
    return resolveFirestoreForApp(this._registry, appName);
  }

  public docRef<T = DocumentData>(
    pathOrRef: string | DocumentReference<T>,
    options?: { app?: string; converter?: FirestoreDataConverter<T> },
  ): DocumentReference<T> {
    const ref = typeof pathOrRef === 'string'
      ? doc(this.getFirestore(options?.app), pathOrRef) as DocumentReference<T>
      : pathOrRef;
    return options?.converter != null ? ref.withConverter(options.converter) : ref;
  }

  public collectionRef<T = DocumentData>(
    pathOrRef: string | CollectionReference<T>,
    options?: { app?: string; converter?: FirestoreDataConverter<T> },
  ): CollectionReference<T> {
    const ref = typeof pathOrRef === 'string'
      ? collection(this.getFirestore(options?.app), pathOrRef) as CollectionReference<T>
      : pathOrRef;
    return options?.converter != null ? ref.withConverter(options.converter) : ref;
  }

  public async getDoc<T = DocumentData>(
    pathOrRef: string | DocumentReference<T>,
    options?: IFirestoreReadOptions<T>,
  ): Promise<T | null> {
    const ref = this.docRef(pathOrRef, options);
    const snapshot = await getDoc(ref);
    return snapshot.exists()
      ? mapDocSnapshot(snapshot, this._idField(options), options?.refField)
      : options?.defaultValue ?? null;
  }

  public async getCollection<T = DocumentData>(
    pathOrRef: string | CollectionReference<T> | Query<T>,
    options?: IFirestoreCollectionOptions<T>,
  ): Promise<T[]> {
    const q = this._buildQuery(pathOrRef, options);
    const snapshot = await getDocs(q);
    const idField = this._idField(options);
    return snapshot.docs.map(d => mapDocSnapshot(d, idField, options?.refField));
  }

  public liveDoc<T = DocumentData>(
    pathOrRef: string | DocumentReference<T>,
    options?: IFirestoreReadOptions<T>,
  ): ILiveDoc<T> {
    return new LiveDoc(this.docRef(pathOrRef, options), this._idField(options), options?.refField, options, this._registry);
  }

  public liveCollection<T = DocumentData>(
    pathOrRef: string | CollectionReference<T> | Query<T>,
    options?: IFirestoreCollectionOptions<T>,
  ): ILiveCollection<T> {
    return new LiveCollection(this._buildQuery(pathOrRef, options), this._idField(options), options?.refField, options, this._registry);
  }

  public addDoc<T extends DocumentData = DocumentData>(
    pathOrRef: string | CollectionReference<T>,
    data: WithFieldValue<T>,
    appName?: string,
  ): Promise<DocumentReference<T>> {
    return addDoc(this.collectionRef<T>(pathOrRef, { app: appName }), data);
  }

  public setDoc<T extends DocumentData = DocumentData>(
    pathOrRef: string | DocumentReference<T>,
    data: WithFieldValue<T>,
    options?: SetOptions & { app?: string },
  ): Promise<void> {
    const { app, ...setOptions } = options ?? {};
    return setDoc(this.docRef(pathOrRef, { app }), data, setOptions);
  }

  public updateDoc<T extends DocumentData = DocumentData>(
    pathOrRef: string | DocumentReference<T>,
    data: UpdateData<T>,
    appName?: string,
  ): Promise<void> {
    return updateDoc(this.docRef(pathOrRef, { app: appName }), data);
  }

  public deleteDoc(pathOrRef: string | DocumentReference, appName?: string): Promise<void> {
    return deleteDoc(this.docRef(pathOrRef, { app: appName }));
  }

  /** @internal */
  private _buildQuery<T>(
    pathOrRef: string | CollectionReference<T> | Query<T>,
    options?: IFirestoreCollectionOptions<T>,
  ): Query<T> {
    let q: Query<T>;
    if (typeof pathOrRef === 'string' || pathOrRef.type === 'collection') {
      const ref = this.collectionRef<DocumentData>(pathOrRef as string | CollectionReference<DocumentData>, { app: options?.app });
      const built: Query<DocumentData> = options?.query != null
        ? options.query(ref)
        : options?.constraints?.length
          ? query(ref, ...options.constraints)
          : ref;
      q = (options?.converter != null ? built.withConverter(options.converter) : built) as Query<T>;
    } else {
      q = options?.converter != null ? pathOrRef.withConverter(options.converter) : pathOrRef;
    }
    return q;
  }

  /** @internal */
  private _idField(options: { idField?: string | false; app?: string } | undefined): string | false {
    return options?.idField ?? this._registry.getAppConfig(options?.app).idField ?? 'id';
  }
}
