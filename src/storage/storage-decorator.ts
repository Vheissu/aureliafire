import { type IContainer, type IIndexable } from '@aurelia/kernel';
import type { StorageReference } from 'firebase/storage';
import { createPropertyBindingDecorator } from '../core/decorator-utilities';
import { ReactivePathBinding } from '../core/reactive-binding';
import { IStorageService } from './interfaces';

export interface IStorageUrlDecoratorOptions<TVm extends object = object> {
  app?: string;
  /** Used when the resolved path is empty or the download fails. */
  fallback?: string | null;
  onError?: (err: Error, vm: TVm) => void;
  /** VM boolean property toggled while the URL is being fetched. */
  loadingProperty?: keyof TVm;
  /** VM property receiving `Error | null`. */
  errorProperty?: keyof TVm;
}

type StorageTarget<TVm extends object> = string | StorageReference | ((vm: TVm) => string | StorageReference | null | undefined);

/**
 * Binds a component property to a Cloud Storage download URL. The path may be
 * static or a reactive factory — VM properties read inside the factory (e.g.
 * `vm.userId`) re-resolve the URL when they change. Stale resolutions are
 * ignored via a version counter.
 */
export function storageUrl<TVm extends object = any>(
  pathOrFactory: StorageTarget<TVm>,
  options?: IStorageUrlDecoratorOptions<TVm>,
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, key, container) =>
    new StorageUrlPropertyBinding<TVm>(vm as IIndexable & TVm, key, container, pathOrFactory, options));
}

class StorageUrlPropertyBinding<TVm extends object> extends ReactivePathBinding<TVm> {
  public constructor(
    vm: IIndexable & TVm,
    key: PropertyKey,
    container: IContainer,
    private readonly _pathOrFactory: StorageTarget<TVm>,
    private readonly _options: IStorageUrlDecoratorOptions<TVm> | undefined,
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
    const options = this._options;
    const vm = this._vm;

    if (resolved == null || resolved === '') {
      this._setTarget(options?.fallback ?? null);
      this._setVmProp(options?.loadingProperty, false);
      this._setVmProp(options?.errorProperty, null);
      return;
    }

    const service = this._container.get(IStorageService);
    const storageRef = typeof resolved === 'string' ? service.ref(resolved, options?.app) : resolved as StorageReference;
    this._setVmProp(options?.loadingProperty, true);
    void service.getDownloadURL(storageRef).then(
      url => {
        if (this._isStale(version)) return;
        this._setTarget(url);
        this._setVmProp(options?.loadingProperty, false);
        this._setVmProp(options?.errorProperty, null);
      },
      (error: Error) => {
        if (this._isStale(version)) return;
        this._setTarget(options?.fallback ?? null);
        this._setVmProp(options?.loadingProperty, false);
        this._setVmProp(options?.errorProperty, error);
        options?.onError?.(error, vm);
      },
    );
  }
}
