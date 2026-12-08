import { type IDisposable, resolve } from '@aurelia/kernel';
import {
  fetchAndActivate,
  getAll,
  getBoolean,
  getNumber,
  getRemoteConfig,
  getString,
  getValue,
  type RemoteConfig,
  type Value,
} from 'firebase/remote-config';
import { IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { isBrowser } from '../core/utilities';
import type { IRemoteConfigService } from './interfaces';

/** @internal */
export function resolveRemoteConfigForApp(registry: IFirebaseAppRegistry, appName?: string): RemoteConfig | null {
  return registry.getService<RemoteConfig | null>('remote-config', appName, (app, config: IFirebaseAppConfig) => {
    if (!isBrowser()) {
      return null;
    }
    try {
      const remoteConfig = config.remoteConfig?.(app) ?? getRemoteConfig(app);
      if (config.remoteConfigSettings != null) {
        remoteConfig.settings = { ...remoteConfig.settings, ...config.remoteConfigSettings };
      }
      if (config.remoteConfigDefaults != null) {
        remoteConfig.defaultConfig = { ...config.remoteConfigDefaults };
      }
      return remoteConfig;
    } catch {
      return null;
    }
  });
}

export class RemoteConfigService implements IRemoteConfigService {
  private readonly _subscribers = new Set<() => void>();

  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
  ) {}

  public getRemoteConfig(appName?: string): RemoteConfig | null {
    return resolveRemoteConfigForApp(this._registry, appName);
  }

  public async fetchAndActivate(appName?: string): Promise<boolean> {
    const remoteConfig = this.getRemoteConfig(appName);
    if (remoteConfig == null) {
      return false;
    }
    const activated = await fetchAndActivate(remoteConfig);
    if (activated) {
      for (const callback of this._subscribers) {
        callback();
      }
    }
    return activated;
  }

  public getString(key: string, appName?: string): string {
    const remoteConfig = this.getRemoteConfig(appName);
    return remoteConfig != null ? getString(remoteConfig, key) : '';
  }

  public getNumber(key: string, appName?: string): number {
    const remoteConfig = this.getRemoteConfig(appName);
    return remoteConfig != null ? getNumber(remoteConfig, key) : 0;
  }

  public getBoolean(key: string, appName?: string): boolean {
    const remoteConfig = this.getRemoteConfig(appName);
    return remoteConfig != null ? getBoolean(remoteConfig, key) : false;
  }

  public getJSON<T = unknown>(key: string, fallback?: T, appName?: string): T | undefined {
    const remoteConfig = this.getRemoteConfig(appName);
    if (remoteConfig == null) {
      return fallback;
    }
    const value = getValue(remoteConfig, key).asString();
    if (value === '') {
      return fallback;
    }
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }

  public getAll(appName?: string): Record<string, Value> {
    const remoteConfig = this.getRemoteConfig(appName);
    return remoteConfig != null ? getAll(remoteConfig) : {};
  }

  public subscribe(callback: () => void): IDisposable {
    this._subscribers.add(callback);
    return { dispose: () => this._subscribers.delete(callback) };
  }
}
