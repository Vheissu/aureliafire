import { type IContainer, type IIndexable, type IServiceLocator, type IDisposable } from '@aurelia/kernel';
import type { Scope } from '@aurelia/runtime';
import type { IBinding } from '@aurelia/runtime-html';
import { createPropertyBindingDecorator } from '../core/decorator-utilities';
import { IRemoteConfigService } from './interfaces';

export interface IRemoteConfigValueDecoratorOptions {
  /** How to read the value. Defaults to `'string'`. */
  type?: 'string' | 'number' | 'boolean' | 'json';
  /** Returned when Remote Config is unavailable or the key is empty. */
  fallback?: unknown;
  /** Named Firebase app. */
  app?: string;
}

/**
 * Binds a component property to a Remote Config value. The value is read on
 * `bind()` and re-read whenever `IRemoteConfigService.fetchAndActivate()`
 * activates new values, so decorated properties across active components stay
 * current.
 */
export function remoteConfigValue(
  key: string,
  options?: IRemoteConfigValueDecoratorOptions,
): (target: unknown, context: DecoratorContext) => void {
  return createPropertyBindingDecorator((vm, prop, container) =>
    new RemoteConfigPropertyBinding(vm as IIndexable, prop, container, key, options));
}

class RemoteConfigPropertyBinding implements IBinding {
  public isBound = false;
  public readonly get: IServiceLocator['get'];
  private _sub?: IDisposable;

  public constructor(
    private readonly _target: IIndexable,
    private readonly _key: PropertyKey,
    private readonly _container: IContainer,
    private readonly _configKey: string,
    private readonly _options: IRemoteConfigValueDecoratorOptions | undefined,
  ) {
    this.get = this._container.get.bind(this._container);
  }

  public bind(_scope: Scope): void {
    if (this.isBound) {
      return;
    }
    const service = this._container.get(IRemoteConfigService);
    const read = () => { this._target[this._key] = this._read(service); };
    read();
    this._sub = service.subscribe(read);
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

  /** @internal */
  private _read(service: IRemoteConfigService): unknown {
    const key = this._configKey;
    const appName = this._options?.app;
    switch (this._options?.type) {
      case 'number':
        return service.getRemoteConfig(appName) == null
          ? this._options?.fallback
          : service.getNumber(key, appName);
      case 'boolean':
        return service.getRemoteConfig(appName) == null
          ? this._options?.fallback
          : service.getBoolean(key, appName);
      case 'json':
        return service.getJSON(key, this._options?.fallback, appName);
      case 'string':
      default: {
        const remoteConfig = service.getRemoteConfig(appName);
        if (remoteConfig == null) {
          return this._options?.fallback;
        }
        const value = service.getString(key, appName);
        return value === '' ? this._options?.fallback ?? value : value;
      }
    }
  }
}
