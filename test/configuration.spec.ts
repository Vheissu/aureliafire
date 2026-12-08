import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, DI, type IContainer } from '@aurelia/kernel';
import { IAppTask } from '@aurelia/runtime-html';
import { deleteApp, getApps, type FirebaseApp } from 'firebase/app';
import * as authMock from './mocks/auth';
import * as firestoreMock from './mocks/firestore';
import * as databaseMock from './mocks/database';
import * as storageMock from './mocks/storage';
import * as functionsMock from './mocks/functions';
import * as analyticsMock from './mocks/analytics';
import * as remoteConfigMock from './mocks/remote-config';

vi.mock('firebase/auth', () => import('./mocks/auth'));
vi.mock('firebase/firestore', () => import('./mocks/firestore'));
vi.mock('firebase/database', () => import('./mocks/database'));
vi.mock('firebase/storage', () => import('./mocks/storage'));
vi.mock('firebase/functions', () => import('./mocks/functions'));
vi.mock('firebase/analytics', () => import('./mocks/analytics'));
vi.mock('firebase/remote-config', () => import('./mocks/remote-config'));

import { FirebaseConfiguration } from '../src/core/configuration';
import { IFirebaseAuth, IAuthService } from '../src/auth/interfaces';
import { IFirestore, IFirestoreService } from '../src/firestore/interfaces';
import { IFirebaseDatabase } from '../src/database/interfaces';
import { IFirebaseStorage } from '../src/storage/interfaces';
import { IFirebaseFunctions } from '../src/functions/interfaces';
import { DEFAULT_APP_NAME, IFirebaseApp, IFirebaseAppRegistry } from '../src/core/interfaces';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };

beforeEach(() => {
  authMock.__reset();
  firestoreMock.__reset();
  databaseMock.__reset();
  storageMock.__reset();
  functionsMock.__reset();
  analyticsMock.__reset();
  remoteConfigMock.__reset();
});

afterEach(async () => {
  delete (globalThis as Record<string, unknown>).__FIREBASE_CONFIG__;
  vi.unstubAllEnvs();
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

async function runTasks(container: IContainer, slot: string): Promise<void> {
  for (const task of container.get(all(IAppTask))) {
    if (task.slot === slot) {
      await task.run();
    }
  }
}

async function boot(...registrations: Parameters<IContainer['register']>): Promise<IContainer> {
  const container = DI.createContainer();
  container.register(...registrations);
  await runTasks(container, 'creating');
  return container;
}

describe('FirebaseConfiguration.configure', () => {
  it('registers the default app from raw FirebaseOptions', async () => {
    const container = await boot(FirebaseConfiguration.configure(options));
    const app = container.get(IFirebaseApp);
    expect(app.name).toBe(DEFAULT_APP_NAME);
    expect(app.options.apiKey).toBe('fake-key');
    expect(container.get(IFirebaseAppRegistry).getApp()).toBe(app);
  });

  it('accepts a full config object with idField', async () => {
    const container = await boot(FirebaseConfiguration.configure({ config: options, idField: 'docId' }));
    expect(container.get(IFirebaseAppRegistry).getAppConfig().idField).toBe('docId');
  });

  it('reuses the same app across containers via getApps()', async () => {
    const container = await boot(FirebaseConfiguration.configure({ config: { apiKey: 'k', projectId: 'p' } }));
    const app = container.get(IFirebaseApp) as FirebaseApp;
    const container2 = await boot(FirebaseConfiguration.configure({ config: { apiKey: 'k', projectId: 'p' } }));
    expect(container2.get(IFirebaseApp)).toBe(app);
  });

  it('.customize builds config from the options callback', async () => {
    const container = await boot(FirebaseConfiguration.customize(o => {
      o.config = options;
      o.idField = 'uid';
    }));
    expect(container.get(IFirebaseApp).name).toBe(DEFAULT_APP_NAME);
    expect(container.get(IFirebaseAppRegistry).getAppConfig().idField).toBe('uid');
  });
});

describe('zero-config discovery', () => {
  it('discovers options from globalThis.__FIREBASE_CONFIG__', async () => {
    (globalThis as Record<string, unknown>).__FIREBASE_CONFIG__ = { apiKey: 'global-key', projectId: 'global-proj' };
    const container = await boot(FirebaseConfiguration);
    expect(container.get(IFirebaseApp).options.apiKey).toBe('global-key');
  });

  it('discovers options from VITE_FIREBASE_* env vars', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'env-key');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'env-proj');
    const container = await boot(FirebaseConfiguration);
    const app = container.get(IFirebaseApp);
    expect(app.options.apiKey).toBe('env-key');
    expect(app.options.projectId).toBe('env-proj');
  });

  it('reuses an existing getApps() app without options', async () => {
    const { initializeApp } = await import('firebase/app');
    const existing = initializeApp(options);
    const container = await boot(FirebaseConfiguration);
    expect(container.get(IFirebaseApp)).toBe(existing);
  });

  it('throws a friendly error when nothing is configured', async () => {
    const container = DI.createContainer();
    container.register(FirebaseConfiguration);
    await expect(runTasks(container, 'creating')).rejects.toThrowError(/Could not resolve Firebase configuration/);
  });
});

describe('named apps', () => {
  it('registers named apps via withApp', async () => {
    const container = await boot(
      FirebaseConfiguration.configure(options).withApp('secondary', { apiKey: 'k2', projectId: 'p2', appId: 'x' }),
    );
    const registry = container.get(IFirebaseAppRegistry);
    expect(registry.getAppNames()).toEqual([DEFAULT_APP_NAME, 'secondary']);
    const secondary = registry.getApp('secondary');
    expect(secondary.name).toBe('secondary');
    expect(secondary.options.apiKey).toBe('k2');
    // services resolve per app
    container.get(IFirestoreService).getFirestore('secondary');
    expect(firestoreMock.getFirestore).toHaveBeenCalledWith(secondary);
  });

  it('rejects reserved app names', () => {
    const config = FirebaseConfiguration.configure(options);
    expect(() => config.withApp('default', { apiKey: 'x' })).toThrowError(/reserved/);
    expect(() => config.withApp(DEFAULT_APP_NAME, { apiKey: 'x' })).toThrowError(/reserved/);
  });

  it('rejects withApp/withEmulators after registration', () => {
    const config = FirebaseConfiguration.configure(options);
    config.register(DI.createContainer());
    expect(() => config.withApp('late', { apiKey: 'x' })).toThrowError(/before the configuration is registered/);
    expect(() => config.withEmulators(true)).toThrowError(/before the configuration is registered/);
  });
});

describe('lazy service resolution', () => {
  it('resolving IFirestore does not initialize other services', async () => {
    const container = await boot(FirebaseConfiguration.configure(options));
    container.get(IFirestore);
    expect(firestoreMock.getFirestore).toHaveBeenCalledTimes(1);
    expect(authMock.getAuth).not.toHaveBeenCalled();
    expect(databaseMock.getDatabase).not.toHaveBeenCalled();
    expect(storageMock.getStorage).not.toHaveBeenCalled();
    expect(functionsMock.getFunctions).not.toHaveBeenCalled();
    expect(analyticsMock.getAnalytics).not.toHaveBeenCalled();
    expect(remoteConfigMock.getRemoteConfig).not.toHaveBeenCalled();
  });
});

describe('emulator auto-connect', () => {
  it('connects every service to its default emulator once', async () => {
    const container = await boot(FirebaseConfiguration.configure({ config: options, emulators: true }));
    const auth = container.get(IFirebaseAuth);
    const firestore = container.get(IFirestore);
    const database = container.get(IFirebaseDatabase);
    const storage = container.get(IFirebaseStorage);
    const functions = container.get(IFirebaseFunctions);

    expect(authMock.connectAuthEmulator).toHaveBeenCalledTimes(1);
    expect(authMock.connectAuthEmulator).toHaveBeenCalledWith(auth, 'http://127.0.0.1:9099', { disableWarnings: false });
    expect(firestoreMock.connectFirestoreEmulator).toHaveBeenCalledTimes(1);
    expect(firestoreMock.connectFirestoreEmulator).toHaveBeenCalledWith(firestore, '127.0.0.1', 8080);
    expect(databaseMock.connectDatabaseEmulator).toHaveBeenCalledWith(database, '127.0.0.1', 9000);
    expect(storageMock.connectStorageEmulator).toHaveBeenCalledWith(storage, '127.0.0.1', 9199);
    expect(functionsMock.connectFunctionsEmulator).toHaveBeenCalledWith(functions, '127.0.0.1', 5001);

    // second resolution hits the registry cache + WeakSet guard
    container.get(IFirestore);
    expect(firestoreMock.connectFirestoreEmulator).toHaveBeenCalledTimes(1);
  });

  it('honours custom emulator host/port settings', async () => {
    const container = await boot(FirebaseConfiguration.configure({
      config: options,
      emulators: { firestore: ['0.0.0.0', 9999], auth: 'http://localhost:9198' },
    }));
    const firestore = container.get(IFirestore);
    const auth = container.get(IFirebaseAuth);
    expect(firestoreMock.connectFirestoreEmulator).toHaveBeenCalledWith(firestore, '0.0.0.0', 9999);
    expect(authMock.connectAuthEmulator).toHaveBeenCalledWith(auth, 'http://localhost:9198');
    expect(databaseMock.connectDatabaseEmulator).not.toHaveBeenCalled();
  });
});

describe('app task lifecycle', () => {
  it('deactivating disposes tracked subscriptions and clears service cache', async () => {
    const container = await boot(FirebaseConfiguration.configure(options));
    container.get(IAuthService);
    expect(authMock.onIdTokenChanged).toHaveBeenCalledTimes(1);
    const unsubscribe = authMock.onIdTokenChanged.mock.results[0].value as ReturnType<typeof vi.fn>;

    const firestoreService = container.get(IFirestoreService);
    firestoreService.getFirestore();
    expect(firestoreMock.getFirestore).toHaveBeenCalledTimes(1);
    // registry-level cache hits don't call the factory again
    firestoreService.getFirestore();
    expect(firestoreMock.getFirestore).toHaveBeenCalledTimes(1);

    await runTasks(container, 'deactivating');

    expect(unsubscribe).toHaveBeenCalled();
    // the service cache was cleared, so the factory runs again
    firestoreService.getFirestore();
    expect(firestoreMock.getFirestore).toHaveBeenCalledTimes(2);
  });
});
