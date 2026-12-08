import { Protocol } from '@aurelia/kernel';
import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { IFirebaseAppConfig, IFirebaseEmulatorConfig } from './interfaces';

export const DEFAULT_EMULATORS: Required<IFirebaseEmulatorConfig> = {
  auth: { host: '127.0.0.1', port: 9099 },
  firestore: { host: '127.0.0.1', port: 8080 },
  database: { host: '127.0.0.1', port: 9000 },
  storage: { host: '127.0.0.1', port: 9199 },
  functions: { host: '127.0.0.1', port: 5001 },
};

const firebaseOptionsKeys = [
  'apiKey',
  'authDomain',
  'databaseURL',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
  'measurementId',
] as const;

const appConfigKeys = [
  'config',
  'name',
  'emulators',
  'auth',
  'firestore',
  'database',
  'storage',
  'functions',
  'functionsRegionOrCustomDomain',
  'analytics',
  'remoteConfig',
  'remoteConfigDefaults',
  'remoteConfigSettings',
  'idField',
] as const;

export function isFirebaseApp(value: unknown): value is FirebaseApp {
  return typeof value === 'object'
    && value !== null
    && 'name' in value
    && 'options' in value
    && 'automaticDataCollectionEnabled' in value;
}

export function isFirebaseOptions(value: unknown): value is FirebaseOptions {
  if (typeof value !== 'object' || value === null || isFirebaseApp(value)) {
    return false;
  }
  for (const key of appConfigKeys) {
    if (key in value) {
      return false;
    }
  }
  return firebaseOptionsKeys.some(key => key in value);
}

export function normalizeAppConfig(input?: FirebaseOptions | FirebaseApp | IFirebaseAppConfig): IFirebaseAppConfig {
  if (input == null) {
    return {};
  }
  if (isFirebaseApp(input) || isFirebaseOptions(input)) {
    return { config: input };
  }
  return { ...input };
}

const viteEnvKeys = [
  ['apiKey', 'VITE_FIREBASE_API_KEY'],
  ['authDomain', 'VITE_FIREBASE_AUTH_DOMAIN'],
  ['databaseURL', 'VITE_FIREBASE_DATABASE_URL'],
  ['projectId', 'VITE_FIREBASE_PROJECT_ID'],
  ['storageBucket', 'VITE_FIREBASE_STORAGE_BUCKET'],
  ['messagingSenderId', 'VITE_FIREBASE_MESSAGING_SENDER_ID'],
  ['appId', 'VITE_FIREBASE_APP_ID'],
  ['measurementId', 'VITE_FIREBASE_MEASUREMENT_ID'],
] as const;

/**
 * Convention-over-configuration discovery of Firebase options. Checks, in
 * order: `globalThis.__FIREBASE_CONFIG__`, `import.meta.env` `VITE_FIREBASE_*`
 * variables, then `process.env` `FIREBASE_*` / `VITE_FIREBASE_*` variables.
 */
export function resolveAutoFirebaseOptions(): FirebaseOptions | undefined {
  const globalConfig = (globalThis as Record<string, unknown>).__FIREBASE_CONFIG__;
  if (isFirebaseOptions(globalConfig)) {
    return globalConfig;
  }

  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const proc = typeof process !== 'undefined' ? process.env : undefined;

  const options: FirebaseOptions = {};
  let found = false;
  for (const [optionKey, viteKey] of viteEnvKeys) {
    const value = env?.[viteKey] ?? proc?.[viteKey.replace(/^VITE_/, '')] ?? proc?.[viteKey];
    if (value != null && value !== '') {
      (options as Record<string, string>)[optionKey] = value;
      found = true;
    }
  }

  return found && (options.apiKey != null || options.projectId != null) ? options : undefined;
}

export type EmulatorHostPort = { host: string; port: number; disableWarnings?: boolean };

/**
 * Normalizes a per-service emulator setting to a host/port pair, or a URL
 * string for Auth (`http://host:port`) which `connectAuthEmulator` expects.
 * `true` falls back to {@link DEFAULT_EMULATORS}.
 */
export function resolveEmulatorHostPort(
  emulators: boolean | IFirebaseEmulatorConfig,
  service: keyof IFirebaseEmulatorConfig,
): string | EmulatorHostPort | undefined {
  if (emulators == null || emulators === false) {
    return undefined;
  }
  const setting = emulators === true ? DEFAULT_EMULATORS[service] : emulators[service];
  if (setting == null) {
    return undefined;
  }
  // Auth accepts a full URL string (`http://host:port`); everything else uses
  // host/port. Callers handle the two shapes.
  if (Array.isArray(setting)) {
    return { host: setting[0], port: setting[1] };
  }
  return setting;
}

/**
 * Pushes `deps` onto the `dependencies` annotation metadata, copying the array
 * first when it is inherited from a base class so base-class metadata is never
 * mutated.
 */
export function attachComponentDependencies(metadata: DecoratorMetadataObject, deps: unknown[]): void {
  const dependenciesKey = Protocol.annotation.keyFor('dependencies');
  if (!Object.prototype.hasOwnProperty.call(metadata, dependenciesKey)) {
    const inherited = metadata[dependenciesKey];
    metadata[dependenciesKey] = Array.isArray(inherited) ? inherited.slice() : [];
  }
  (metadata[dependenciesKey] as unknown[]).push(...deps);
}

export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

export function isDocumentPath(path: string): boolean {
  const segments = path.split('/').filter(Boolean);
  return segments.length > 0 && segments.length % 2 === 0;
}

export function isCollectionPath(path: string): boolean {
  const segments = path.split('/').filter(Boolean);
  return segments.length > 0 && segments.length % 2 === 1;
}
