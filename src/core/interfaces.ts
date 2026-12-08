import { DI, type IDisposable, type IRegistry } from '@aurelia/kernel';
import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { Database } from 'firebase/database';
import type { FirebaseStorage } from 'firebase/storage';
import type { Functions } from 'firebase/functions';
import type { Analytics } from 'firebase/analytics';
import type { RemoteConfig, RemoteConfigSettings } from 'firebase/remote-config';

export const DEFAULT_APP_NAME = '[DEFAULT]';

export interface IFirebaseEmulatorConfig {
  auth?: string | { host: string; port: number; disableWarnings?: boolean };
  firestore?: [host: string, port: number] | { host: string; port: number };
  database?: [host: string, port: number] | { host: string; port: number };
  storage?: [host: string, port: number] | { host: string; port: number };
  functions?: [host: string, port: number] | { host: string; port: number };
}

export interface IFirebaseAppConfig {
  /**
   * Firebase options, an already-initialized `FirebaseApp`, or a factory
   * returning one. When omitted, configuration is discovered automatically
   * (`__FIREBASE_CONFIG__`, `VITE_FIREBASE_*` env vars, `FIREBASE_*` env vars)
   * or an existing app of the same name is reused.
   */
  config?: FirebaseOptions | FirebaseApp | (() => FirebaseApp);
  /** App name. Defaults to `[DEFAULT]`. */
  name?: string;
  /** Connect service emulators: `true` uses default ports, or override per service. */
  emulators?: boolean | IFirebaseEmulatorConfig;
  /** Custom `Auth` factory (e.g. `initializeAuth` with persistence). */
  auth?: (app: FirebaseApp) => Auth;
  /** Custom `Firestore` factory (e.g. `initializeFirestore` with cache settings). */
  firestore?: (app: FirebaseApp) => Firestore;
  /** Custom `Database` factory. */
  database?: (app: FirebaseApp) => Database;
  /** Custom `FirebaseStorage` factory. */
  storage?: (app: FirebaseApp) => FirebaseStorage;
  /** Custom `Functions` factory. */
  functions?: (app: FirebaseApp) => Functions;
  /** Region or custom domain used when no custom `functions` factory is supplied. */
  functionsRegionOrCustomDomain?: string;
  /** Custom `Analytics` factory. */
  analytics?: (app: FirebaseApp) => Analytics;
  /** Custom `RemoteConfig` factory. */
  remoteConfig?: (app: FirebaseApp) => RemoteConfig;
  remoteConfigDefaults?: Record<string, string | number | boolean>;
  remoteConfigSettings?: Partial<RemoteConfigSettings>;
  /** Field name injected with the document id on reads. `false` disables. Defaults to `'id'`. */
  idField?: string | false;
}

export const IFirebaseApp = /*@__PURE__*/DI.createInterface<FirebaseApp>('IFirebaseApp');

export const IFirebaseAppRegistry = /*@__PURE__*/DI.createInterface<IFirebaseAppRegistry>('IFirebaseAppRegistry');
export interface IFirebaseAppRegistry {
  getApp(name?: string): FirebaseApp;
  hasApp(name?: string): boolean;
  getAppConfig(name?: string): IFirebaseAppConfig;
  registerApp(name: string, app: FirebaseApp, config?: IFirebaseAppConfig): void;
  initializeFromConfig(name: string, config: IFirebaseAppConfig): FirebaseApp;
  getAppNames(): string[];
  getService<T>(kind: FirebaseServiceKind, appName?: string, factory?: (app: FirebaseApp, config: IFirebaseAppConfig) => T): T;
  isEmulatorConnected(serviceInstance: object): boolean;
  markEmulatorConnected(serviceInstance: object): void;
  trackDisposable(disposable: IDisposable | (() => void)): void;
  dispose(): void;
}

export type FirebaseServiceKind = 'auth' | 'firestore' | 'database' | 'storage' | 'functions' | 'analytics' | 'remote-config';

export interface IFirebaseConfiguration extends IRegistry {
  withApp(name: string, config: FirebaseOptions | IFirebaseAppConfig): IFirebaseConfiguration;
  withEmulators(emulators?: boolean | IFirebaseEmulatorConfig): IFirebaseConfiguration;
}
