import { type IContainer, type IIndexable } from '@aurelia/kernel';
import { onValue, type DatabaseReference, type Query } from 'firebase/database';
import { createPropertyBindingDecorator } from '../core/decorator-utilities';
import { ReactivePathBinding } from '../core/reactive-binding';
import { IDatabaseService } from './interfaces';

export interface IRtdbValueDecoratorOptions<T = unknown, TVm extends object = object> {
  app?: string;
  defaultValue?: T | null;
  onError?: (err: Error, vm: TVm) => void;
  /** VM boolean property toggled while the first snapshot is in flight. */
  loadingProperty?: keyof TVm;
  /** VM property receiving `Error | null`. */
  errorProperty?: keyof TVm;
}

export interface IRtdbListDecoratorOptions<T = unknown, TVm extends object = object> {
  /** Field injected with the child's key. `false` disables. Defaults to `'key'`. */
  keyField?: string | false;
  app?: string;
  defaultValue?: T[];
  onError?: (err: Error, vm: TVm) => void;
  loadingProperty?: keyof TVm;
  errorProperty?: keyof TVm;
}

type RtdbTarget<TVm extends object> = string | DatabaseReference | Query | ((vm: TVm) => string | DatabaseReference | Query | null | undefined);

/**
 * Binds a component property to a Realtime Database value at a path/ref. A
 * factory path is tracked reactively: VM properties read inside it (e.g.
 * `vm.roomId`) re-subscribe the listener when they change.
 */
export function rtdbValue<T = unknown, TVm extends object = any>(
  pathOrFactory: RtdbTarget<TVm>,
  options?: IRtdbValueDecoratorOptions<T, TVm>,
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, key, container) =>
    new RtdbValuePropertyBinding<T, TVm>(vm as IIndexable & TVm, key, container, pathOrFactory, options));
}

/**
 * Binds a component property to a Realtime Database list. Child keys are
 * injected under `keyField` (default `'key'`); pass `keyField: false` to
 * keep raw values.
 */
export function rtdbList<T = unknown, TVm extends object = any>(
  pathOrFactory: RtdbTarget<TVm>,
  options?: IRtdbListDecoratorOptions<T, TVm>,
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, key, container) =>
    new RtdbListPropertyBinding<T, TVm>(vm as IIndexable & TVm, key, container, pathOrFactory, options));
}

class RtdbValuePropertyBinding<T, TVm extends object> extends ReactivePathBinding<TVm> {
  public constructor(
    vm: IIndexable & TVm,
    key: PropertyKey,
    container: IContainer,
    private readonly _pathOrFactory: RtdbTarget<TVm>,
    private readonly _options: IRtdbValueDecoratorOptions<T, TVm> | undefined,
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

    if (resolved == null || resolved === '') {
      this._setTarget(options?.defaultValue ?? null);
      this._setVmProp(options?.loadingProperty, false);
      this._setVmProp(options?.errorProperty, null);
      return;
    }

    const db = this._container.get(IDatabaseService);
    const q = typeof resolved === 'string' ? db.ref(resolved, options?.app) : resolved as Query;
    this._setVmProp(options?.loadingProperty, true);
    this._setListener(onValue(q,
      snapshot => {
        if (this._isStale(version)) return;
        this._setTarget(snapshot.exists() ? snapshot.val() as T : options?.defaultValue ?? null);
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

class RtdbListPropertyBinding<T, TVm extends object> extends ReactivePathBinding<TVm> {
  public constructor(
    vm: IIndexable & TVm,
    key: PropertyKey,
    container: IContainer,
    private readonly _pathOrFactory: RtdbTarget<TVm>,
    private readonly _options: IRtdbListDecoratorOptions<T, TVm> | undefined,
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
    const keyField = options?.keyField ?? 'key';

    if (resolved == null || resolved === '') {
      this._setTarget(options?.defaultValue ?? []);
      this._setVmProp(options?.loadingProperty, false);
      this._setVmProp(options?.errorProperty, null);
      return;
    }

    const db = this._container.get(IDatabaseService);
    const q = typeof resolved === 'string' ? db.ref(resolved, options?.app) : resolved as Query;
    this._setVmProp(options?.loadingProperty, true);
    this._setListener(onValue(q,
      snapshot => {
        if (this._isStale(version)) return;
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
        this._setTarget(items.length === 0 ? options?.defaultValue ?? [] : items);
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
