import type { IDisposable } from '@aurelia/kernel';
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  DEFAULT_APP_NAME,
  type FirebaseServiceKind,
  type IFirebaseAppConfig,
  type IFirebaseAppRegistry,
} from './interfaces';
import { isFirebaseApp, isFirebaseOptions, resolveAutoFirebaseOptions } from './utilities';

export class FirebaseAppRegistry implements IFirebaseAppRegistry {
  private readonly _apps = new Map<string, FirebaseApp>();
  private readonly _configs = new Map<string, IFirebaseAppConfig>();
  private readonly _services = new Map<string, Map<FirebaseServiceKind, unknown>>();
  private readonly _connectedEmulators = new WeakSet<object>();
  private readonly _disposables = new Set<IDisposable | (() => void)>();

  public getApp(name?: string): FirebaseApp {
    const appName = name ?? DEFAULT_APP_NAME;
    const app = this._apps.get(appName);
    if (app == null) {
      throw new Error(`No Firebase app named "${appName}" is registered. Register it via FirebaseConfiguration.configure({ name: "${appName}", ... }) or .withApp("${appName}", { ... }).`);
    }
    return app;
  }

  public hasApp(name?: string): boolean {
    return this._apps.has(name ?? DEFAULT_APP_NAME);
  }

  public getAppConfig(name?: string): IFirebaseAppConfig {
    return this._configs.get(name ?? DEFAULT_APP_NAME) ?? {};
  }

  public registerApp(name: string, app: FirebaseApp, config: IFirebaseAppConfig = {}): void {
    this._apps.set(name, app);
    this._configs.set(name, { ...config, name });
  }

  public getAppNames(): string[] {
    return [...this._apps.keys()];
  }

  public getService<T>(
    kind: FirebaseServiceKind,
    appName: string | undefined,
    factory?: (app: FirebaseApp, config: IFirebaseAppConfig) => T,
  ): T {
    const name = appName ?? DEFAULT_APP_NAME;
    let byKind = this._services.get(name);
    if (byKind == null) {
      byKind = new Map();
      this._services.set(name, byKind);
    }
    let service = byKind.get(kind) as T | undefined;
    if (service == null) {
      if (factory == null) {
        throw new Error(`No factory provided to create the "${kind}" service for app "${name}".`);
      }
      service = factory(this.getApp(name), this.getAppConfig(name));
      byKind.set(kind, service);
    }
    return service;
  }

  public isEmulatorConnected(serviceInstance: object): boolean {
    return this._connectedEmulators.has(serviceInstance);
  }

  public markEmulatorConnected(serviceInstance: object): void {
    this._connectedEmulators.add(serviceInstance);
  }

  public trackDisposable(disposable: IDisposable | (() => void)): void {
    this._disposables.add(disposable);
  }

  /**
   * Runs all tracked disposables and clears cached service instances. Firebase
   * apps themselves are left registered so they can be reused across test
   * fixtures or app restarts sharing the same underlying `getApps()` pool.
   */
  public dispose(): void {
    for (const disposable of this._disposables) {
      try {
        if (typeof disposable === 'function') {
          disposable();
        } else {
          disposable.dispose();
        }
      } catch {
        // best-effort cleanup; a failing subscription must not block the rest
      }
    }
    this._disposables.clear();
    this._services.clear();
  }

  /**
   * Initializes (or reuses) the `FirebaseApp` for `appName` according to the
   * config shape: factory function, existing `FirebaseApp`, `FirebaseOptions`,
   * or zero-config auto-discovery.
   */
  public initializeFromConfig(appName: string, appConfig: IFirebaseAppConfig): FirebaseApp {
    const source = appConfig.config;

    let app: FirebaseApp;
    if (typeof source === 'function') {
      app = source();
    } else if (isFirebaseApp(source)) {
      app = source;
    } else {
      app = this._resolveOrInitialize(appName, isFirebaseOptions(source) ? source : undefined);
    }

    this.registerApp(appName, app, appConfig);
    return app;
  }

  private _resolveOrInitialize(appName: string, options?: ReturnType<typeof resolveAutoFirebaseOptions>): FirebaseApp {
    const existing = getApps().find(candidate => candidate.name === appName);
    if (existing != null) {
      return existing;
    }

    const resolved = options ?? resolveAutoFirebaseOptions();
    if (resolved == null) {
      throw new Error(
        `Could not resolve Firebase configuration for app "${appName}". `
        + `Pass options to FirebaseConfiguration.configure({ apiKey: ..., projectId: ..., ... }), `
        + `define globalThis.__FIREBASE_CONFIG__, or set VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID `
        + `(or matching FIREBASE_* / VITE_FIREBASE_* environment variables).`,
      );
    }

    return initializeApp(resolved, appName === DEFAULT_APP_NAME ? undefined : appName);
  }
}
