import { type IContainer, type IIndexable, type IServiceLocator, type IDisposable } from '@aurelia/kernel';
import type { Scope } from '@aurelia/runtime';
import type { IBinding } from '@aurelia/runtime-html';
import type { User } from 'firebase/auth';
import { createPropertyBindingDecorator } from '../core/decorator-utilities';
import { IAuthService, type IAuthState } from './interfaces';

export interface IAuthUserDecoratorOptions {
  /** Named Firebase app to read auth state from. */
  app?: string;
}

/**
 * Binds a component property to the current `User` (or a projection of the
 * auth state) and keeps it updated on every auth state change.
 *
 * ```ts
 * class Profile {
 *   \@authUser() user: User | null;
 *   \@authUser((user, state) => user?.displayName ?? 'Anonymous') name: string;
 * }
 * ```
 */
export function authUser(options?: IAuthUserDecoratorOptions): (target: unknown, context: DecoratorContext) => void;
export function authUser<K>(selector: (user: User | null, state: IAuthState) => K, options?: IAuthUserDecoratorOptions): (target: unknown, context: DecoratorContext) => void;
export function authUser(
  selectorOrOptions?: ((user: User | null, state: IAuthState) => unknown) | IAuthUserDecoratorOptions,
  maybeOptions?: IAuthUserDecoratorOptions,
): (target: unknown, context: DecoratorContext) => void {
  const selector = typeof selectorOrOptions === 'function' ? selectorOrOptions : undefined;
  const options = typeof selectorOrOptions === 'function' ? maybeOptions : selectorOrOptions;
  return createPropertyBindingDecorator((vm, key, container) =>
    new AuthUserPropertyBinding(vm as IIndexable, key, container, selector, options?.app));
}

class AuthUserPropertyBinding implements IBinding {
  public isBound = false;
  public readonly get: IServiceLocator['get'];
  private _sub?: IDisposable;

  public constructor(
    private readonly _target: IIndexable,
    private readonly _key: PropertyKey,
    private readonly _container: IContainer,
    private readonly _selector: ((user: User | null, state: IAuthState) => unknown) | undefined,
    private readonly _appName: string | undefined,
  ) {
    this.get = this._container.get.bind(this._container);
  }

  public bind(_scope: Scope): void {
    if (this.isBound) {
      return;
    }
    const auth = this._container.get(IAuthService).forApp(this._appName);
    this._sub = auth.subscribe(state => {
      this._target[this._key] = this._selector != null ? this._selector(state.user, state) : state.user;
    });
    this.isBound = true;
  }

  public unbind(): void {
    if (!this.isBound) {
      return;
    }
    this.isBound = false;
    this._sub?.dispose();
    this._sub = void 0;
  }
}
