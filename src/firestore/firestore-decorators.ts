import { type IContainer, type IIndexable } from '@aurelia/kernel';
import {
  onSnapshot,
  query,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type FirestoreDataConverter,
  type Query,
  type QueryConstraint,
} from 'firebase/firestore';
import { createPropertyBindingDecorator } from '../core/decorator-utilities';
import { ReactivePathBinding } from '../core/reactive-binding';
import { IFirebaseAppRegistry } from '../core/interfaces';
import { IFirestoreService } from './interfaces';
import { mapDocSnapshot } from './firestore-service';

export interface IFirestoreDocDecoratorOptions<T = DocumentData, TVm extends object = object> {
  idField?: string | false;
  refField?: string | false;
  converter?: FirestoreDataConverter<T>;
  app?: string;
  defaultValue?: T | null;
  onError?: (error: Error, vm: TVm) => void;
  /** VM boolean property toggled while the snapshot is in flight. */
  loadingProperty?: keyof TVm;
  /** VM property receiving `Error | null`. */
  errorProperty?: keyof TVm;
}

export interface IFirestoreCollectionDecoratorOptions<T = DocumentData, TVm extends object = object> {
  idField?: string | false;
  refField?: string | false;
  converter?: FirestoreDataConverter<T>;
  app?: string;
  defaultValue?: T[];
  constraints?: QueryConstraint[];
  /**
   * Build a `Query` from the collection ref. VM properties read inside the
   * factory are tracked: when they change, the listener re-subscribes to the
   * freshly built query.
   */
  query?: (ref: CollectionReference<DocumentData>, vm: TVm) => Query<DocumentData>;
  onError?: (error: Error, vm: TVm) => void;
  loadingProperty?: keyof TVm;
  errorProperty?: keyof TVm;
}

type DocTarget<T, TVm extends object> = string | DocumentReference<T> | ((vm: TVm) => string | DocumentReference<T> | null | undefined);
type CollectionTarget<T, TVm extends object> = string | CollectionReference<T> | Query<T> | ((vm: TVm) => string | CollectionReference<T> | Query<T> | null | undefined);

/**
 * Binds a component property to a Firestore document. The path may be a
 * static string/`DocumentReference` or a factory: any reactive VM property
 * read inside the factory (e.g. `vm.userId`) automatically tears down the old
 * `onSnapshot` listener and subscribes to the new document.
 *
 * ```ts
 * class UserPage {
 *   \@firestoreDoc(vm => `users/${vm.userId}`, { loadingProperty: 'busy' })
 *   user: UserDoc | null;
 * }
 * ```
 */
export function firestoreDoc<T = DocumentData, TVm extends object = any>(
  pathOrFactory: DocTarget<T, TVm>,
  options?: IFirestoreDocDecoratorOptions<T, TVm>,
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, key, container) =>
    new FirestoreDocPropertyBinding<T, TVm>(vm as IIndexable & TVm, key, container, pathOrFactory, options));
}

/**
 * Binds a component property to a Firestore collection/query array. Both a
 * path factory and a `query` factory participate in reactive tracking, so
 * `(vm) => \`projects/${vm.projectId}/tasks\`` and
 * `query: (ref, vm) => query(ref, where('done', '==', vm.showDone))` both
 * re-subscribe when the underlying VM values change.
 */
export function firestoreCollection<T = DocumentData, TVm extends object = any>(
  pathOrFactory: CollectionTarget<T, TVm>,
  options?: IFirestoreCollectionDecoratorOptions<T, TVm>,
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, key, container) =>
    new FirestoreCollectionPropertyBinding<T, TVm>(vm as IIndexable & TVm, key, container, pathOrFactory, options));
}

class FirestoreDocPropertyBinding<T, TVm extends object> extends ReactivePathBinding<TVm> {
  /** @internal */
  private _idField: string | false = false;

  public constructor(
    vm: IIndexable & TVm,
    key: PropertyKey,
    container: IContainer,
    private readonly _pathOrFactory: DocTarget<T, TVm>,
    private readonly _options: IFirestoreDocDecoratorOptions<T, TVm> | undefined,
  ) {
    super(vm, key, container);
  }

  protected _createGetter(): ((vm: TVm) => unknown) | null {
    const factory = this._pathOrFactory;
    return typeof factory === 'function' ? vm => factory(vm) : null;
  }

  protected _resolveStatic(): unknown {
    return this._pathOrFactory;
  }

  protected _onResolved(resolved: unknown): void {
    const version = ++this._version;
    this._stopListener();
    const options = this._options;
    const vm = this._vm;
    this._idField = options?.idField
      ?? this._container.get(IFirebaseAppRegistry).getAppConfig(options?.app).idField
      ?? 'id';

    if (resolved == null || resolved === '') {
      this._setTarget(options?.defaultValue ?? null);
      this._setVmProp(options?.loadingProperty, false);
      this._setVmProp(options?.errorProperty, null);
      return;
    }

    const ref = this._container.get(IFirestoreService).docRef(
      resolved as string | DocumentReference<T>,
      { app: options?.app, converter: options?.converter },
    );
    this._setVmProp(options?.loadingProperty, true);
    this._setListener(onSnapshot(ref,
      snapshot => {
        if (this._isStale(version)) return;
        this._setTarget(snapshot.exists()
          ? mapDocSnapshot(snapshot, this._idField, options?.refField)
          : options?.defaultValue ?? null);
        this._setVmProp(options?.loadingProperty, false);
        this._setVmProp(options?.errorProperty, null);
      },
      error => {
        if (this._isStale(version)) return;
        this._setVmProp(options?.loadingProperty, false);
        this._setVmProp(options?.errorProperty, error);
        options?.onError?.(error, vm);
      },
    ));
  }

}

class FirestoreCollectionPropertyBinding<T, TVm extends object> extends ReactivePathBinding<TVm> {
  /** @internal */
  private _idField: string | false = false;

  public constructor(
    vm: IIndexable & TVm,
    key: PropertyKey,
    container: IContainer,
    private readonly _pathOrFactory: CollectionTarget<T, TVm>,
    private readonly _options: IFirestoreCollectionDecoratorOptions<T, TVm> | undefined,
  ) {
    super(vm, key, container);
  }

  protected _createGetter(): ((vm: TVm) => unknown) | null {
    const factory = this._pathOrFactory;
    const buildQuery = this._options?.query;
    if (typeof factory !== 'function' && buildQuery == null) {
      return null;
    }
    // The getter returns the built Query so a VM-driven path or VM-driven
    // query clause both trigger re-subscription when their inputs change.
    return vm => this._buildTargetQuery(
      (typeof factory === 'function' ? factory(vm) : factory) as string | CollectionReference<T> | Query<T> | null | undefined,
      vm,
    );
  }

  protected _resolveStatic(): unknown {
    return this._buildTargetQuery(this._pathOrFactory as string | CollectionReference<T> | Query<T>, this._vm);
  }

  protected _onResolved(resolved: unknown): void {
    const version = ++this._version;
    this._stopListener();
    const options = this._options;
    const vm = this._vm;
    this._idField = options?.idField
      ?? this._container.get(IFirebaseAppRegistry).getAppConfig(options?.app).idField
      ?? 'id';

    if (resolved == null) {
      this._setTarget(options?.defaultValue ?? []);
      this._setVmProp(options?.loadingProperty, false);
      this._setVmProp(options?.errorProperty, null);
      return;
    }

    this._setVmProp(options?.loadingProperty, true);
    this._setListener(onSnapshot(resolved as Query<T>,
      snapshot => {
        if (this._isStale(version)) return;
        this._setTarget(snapshot.docs.map(d => mapDocSnapshot(d, this._idField, options?.refField)));
        this._setVmProp(options?.loadingProperty, false);
        this._setVmProp(options?.errorProperty, null);
      },
      error => {
        if (this._isStale(version)) return;
        this._setVmProp(options?.loadingProperty, false);
        this._setVmProp(options?.errorProperty, error);
        options?.onError?.(error, vm);
      },
    ));
  }

  /** @internal */
  private _buildTargetQuery(
    target: string | CollectionReference<T> | Query<T> | null | undefined,
    vm: TVm,
  ): Query<T> | null {
    const options = this._options;
    if (target == null || target === '') {
      return null;
    }
    let q: Query<T>;
    if (typeof target === 'string' || target.type === 'collection') {
      const ref = this._container.get(IFirestoreService).collectionRef<DocumentData>(
        target as string | CollectionReference<DocumentData>,
        { app: options?.app },
      );
      const built: Query<DocumentData> = options?.query != null
        ? options.query(ref, vm)
        : options?.constraints?.length
          ? query(ref, ...options.constraints)
          : ref;
      q = built as unknown as Query<T>;
    } else {
      q = target;
    }
    return options?.converter != null ? q.withConverter(options.converter) : q;
  }

}
