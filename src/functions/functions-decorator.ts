import { type IContainer, type IIndexable, type IServiceLocator, type IDisposable } from '@aurelia/kernel';
import type { Scope } from '@aurelia/runtime';
import type { IBinding } from '@aurelia/runtime-html';
import type { HttpsCallableOptions } from 'firebase/functions';
import { createPropertyBindingDecorator } from '../core/decorator-utilities';
import { IFunctionsService } from './interfaces';

/**
 * Binds a component field to a prepared callable invoker:
 *
 * ```ts
 * class Payments {
 *   \@callable<CheckoutData, CheckoutResult>('createCheckout')
 *   checkout!: (data?: CheckoutData) => Promise<CheckoutResult>;
 * }
 * ```
 */
export function callable<TData = unknown, TResult = unknown>(
  functionName: string,
  options?: HttpsCallableOptions & { app?: string },
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, key, container) =>
    new CallablePropertyBinding<TData, TResult>(vm as IIndexable, key, container, functionName, options));
}

class CallablePropertyBinding<TData = unknown, TResult = unknown> implements IBinding {
  public isBound = false;
  public readonly get: IServiceLocator['get'];
  private _sub?: IDisposable;

  public constructor(
    private readonly _target: IIndexable,
    private readonly _key: PropertyKey,
    private readonly _container: IContainer,
    private readonly _functionName: string,
    private readonly _options: (HttpsCallableOptions & { app?: string }) | undefined,
  ) {
    this.get = this._container.get.bind(this._container);
  }

  public bind(_scope: Scope): void {
    if (this.isBound) {
      return;
    }
    this._target[this._key] = this._container.get(IFunctionsService)
      .callable<TData, TResult>(this._functionName, this._options);
    this.isBound = true;
  }

  public unbind(): void {
    if (!this.isBound) {
      return;
    }
    this.isBound = false;
    this._sub?.dispose();
    this._sub = void 0;
    this._target[this._key] = void 0;
  }
}
