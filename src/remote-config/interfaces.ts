import { DI, type IDisposable } from '@aurelia/kernel';
import type { RemoteConfig, Value } from 'firebase/remote-config';

/**
 * May resolve to `null` outside the browser. Use
 * `IRemoteConfigService.getRemoteConfig()` for a typed `| null`.
 */
export const IFirebaseRemoteConfig = /*@__PURE__*/DI.createInterface<RemoteConfig>('IFirebaseRemoteConfig');

export const IRemoteConfigService = /*@__PURE__*/DI.createInterface<IRemoteConfigService>('IRemoteConfigService');
export interface IRemoteConfigService {
  /**
   * `null` when not in a browser or Remote Config is unavailable. App-config
   * `remoteConfigSettings` / `remoteConfigDefaults` are applied on first
   * resolution.
   */
  getRemoteConfig(appName?: string): RemoteConfig | null;
  /** Fetches and activates; notifies subscribers when activation updates values. */
  fetchAndActivate(appName?: string): Promise<boolean>;
  getString(key: string, appName?: string): string;
  getNumber(key: string, appName?: string): number;
  getBoolean(key: string, appName?: string): boolean;
  getJSON<T = unknown>(key: string, fallback?: T, appName?: string): T | undefined;
  getAll(appName?: string): Record<string, Value>;
  subscribe(callback: () => void): IDisposable;
}
