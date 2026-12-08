import { type IContainer, type IIndexable, type IServiceLocator } from '@aurelia/kernel';
import { type IEffect, IObservation, type Scope } from '@aurelia/runtime';
import type { IBinding } from '@aurelia/runtime-html';

/**
 * Base for decorator-driven property bindings that subscribe to a Firebase
 * resource resolved from a (possibly reactive) VM expression. Subclasses
 * provide a getter whose tracked reads drive re-subscription via
 * {@link IObservation.watch}, plus the per-resolution subscribe logic.
 */
export abstract class ReactivePathBinding<TVm extends object> implements IBinding {
  public isBound = false;
  public readonly get: IServiceLocator['get'];

  /** @internal */ protected _effect?: IEffect;
  /** @internal */ private _unsub: (() => void) | null = null;
  /** @internal */ protected _version = 0;

  protected constructor(
    protected readonly _vm: IIndexable & TVm,
    private readonly _key: PropertyKey,
    protected readonly _container: IContainer,
  ) {
    this.get = this._container.get.bind(this._container);
  }

  public bind(_scope: Scope): void {
    if (this.isBound) {
      return;
    }
    this.isBound = true;
    const getter = this._createGetter();
    if (getter != null) {
      this._effect = this._container.get(IObservation).watch(
        this._vm,
        getter,
        resolved => this._onResolved(resolved),
        { immediate: true },
      );
    } else {
      this._onResolved(this._resolveStatic());
    }
  }

  public unbind(): void {
    if (!this.isBound) {
      return;
    }
    this.isBound = false;
    this._version++;
    this._effect?.stop();
    this._effect = void 0;
    this._stopListener();
  }

  /** Returns the reactive getter, or `null` for a purely static target. */
  protected abstract _createGetter(): ((vm: TVm) => unknown) | null;
  protected abstract _resolveStatic(): unknown;
  protected abstract _onResolved(resolved: unknown): void;

  protected _setTarget(value: unknown): void {
    (this._vm as IIndexable)[this._key] = value;
  }

  protected _isStale(version: number): boolean {
    return !this.isBound || version !== this._version;
  }

  protected _setListener(unsub: (() => void) | null): void {
    this._unsub = unsub;
  }

  /** @internal */
  protected _stopListener(): void {
    this._unsub?.();
    this._unsub = null;
  }

  /** @internal */
  protected _setVmProp(prop: keyof TVm | undefined, value: unknown): void {
    if (prop != null) {
      (this._vm as IIndexable)[prop as string] = value;
    }
  }
}
