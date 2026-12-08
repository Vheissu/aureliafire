import { describe, it, expect, afterEach } from 'vitest';
import { all, DI } from '@aurelia/kernel';
import { IAppTask } from '@aurelia/runtime-html';
import { deleteApp, getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { FirebaseAppRegistry } from '../src/core/app-registry';
import { FirebaseConfiguration } from '../src/core/configuration';
import {
  DEFAULT_APP_NAME,
  IFirebaseApp,
  IFirebaseAppRegistry,
} from '../src/core/interfaces';
import {
  DEFAULT_EMULATORS,
  isCollectionPath,
  isDocumentPath,
  isFirebaseApp,
  isFirebaseOptions,
  normalizeAppConfig,
  resolveEmulatorHostPort,
} from '../src/core/utilities';

const createdApps: FirebaseApp[] = [];

afterEach(async () => {
  for (const app of createdApps.splice(0)) {
    await deleteApp(app);
  }
});

function makeApp(name?: string): FirebaseApp {
  const app = initializeApp({ apiKey: 'fake', projectId: 'demo-aureliafire', appId: '1:2:web:3' }, name);
  createdApps.push(app);
  return app;
}

describe('utilities', () => {
  it('detects FirebaseApp vs FirebaseOptions vs app config', () => {
    const app = makeApp('shape-check');
    expect(isFirebaseApp(app)).toBe(true);
    expect(isFirebaseApp({ apiKey: 'x' })).toBe(false);
    expect(isFirebaseOptions({ apiKey: 'x', projectId: 'p' })).toBe(true);
    expect(isFirebaseOptions(app)).toBe(false);
    expect(isFirebaseOptions({ config: { apiKey: 'x' } })).toBe(false);
    expect(isFirebaseOptions({ emulators: true })).toBe(false);
    expect(isFirebaseOptions({})).toBe(false);
  });

  it('normalizes app config inputs', () => {
    const app = makeApp('normalize');
    expect(normalizeAppConfig()).toEqual({});
    expect(normalizeAppConfig(app)).toEqual({ config: app });
    expect(normalizeAppConfig({ apiKey: 'k' })).toEqual({ config: { apiKey: 'k' } });
    expect(normalizeAppConfig({ config: { apiKey: 'k' }, emulators: true }))
      .toEqual({ config: { apiKey: 'k' }, emulators: true });
  });

  it('classifies document vs collection paths', () => {
    expect(isDocumentPath('a/b')).toBe(true);
    expect(isDocumentPath('a/b/c/d')).toBe(true);
    expect(isDocumentPath('a')).toBe(false);
    expect(isDocumentPath('')).toBe(false);
    expect(isCollectionPath('a')).toBe(true);
    expect(isCollectionPath('a/b/c')).toBe(true);
    expect(isCollectionPath('a/b')).toBe(false);
    expect(isCollectionPath('')).toBe(false);
  });

  it('resolves emulator host/port settings', () => {
    expect(resolveEmulatorHostPort(false, 'firestore')).toBeUndefined();
    expect(resolveEmulatorHostPort(true, 'firestore')).toEqual(DEFAULT_EMULATORS.firestore);
    expect(resolveEmulatorHostPort(true, 'auth')).toEqual(DEFAULT_EMULATORS.auth);
    expect(resolveEmulatorHostPort({ firestore: ['0.0.0.0', 9999] }, 'firestore'))
      .toEqual({ host: '0.0.0.0', port: 9999 });
    expect(resolveEmulatorHostPort({ auth: 'http://localhost:9099' }, 'auth'))
      .toBe('http://localhost:9099');
    expect(resolveEmulatorHostPort({ database: { host: 'h', port: 1 } }, 'database'))
      .toEqual({ host: 'h', port: 1 });
    expect(resolveEmulatorHostPort({}, 'storage')).toBeUndefined();
  });
});

describe('FirebaseAppRegistry', () => {
  it('registers, looks up and caches services per app', () => {
    const registry = new FirebaseAppRegistry();
    const app = makeApp('registered');
    registry.registerApp('registered', app, { idField: 'uid' });

    expect(registry.hasApp('registered')).toBe(true);
    expect(registry.getApp('registered')).toBe(app);
    expect(registry.getAppNames()).toEqual(['registered']);
    expect(registry.getAppConfig('registered').idField).toBe('uid');
    expect(() => registry.getApp('missing')).toThrowError(/No Firebase app named "missing"/);

    let calls = 0;
    const factory = () => (++calls, { tag: 'svc' });
    const first = registry.getService('firestore', 'registered', factory);
    const second = registry.getService('firestore', 'registered', factory);
    expect(first).toBe(second);
    expect(calls).toBe(1);
  });

  it('tracks emulator connections and disposables', () => {
    const registry = new FirebaseAppRegistry();
    const marker = {};
    expect(registry.isEmulatorConnected(marker)).toBe(false);
    registry.markEmulatorConnected(marker);
    expect(registry.isEmulatorConnected(marker)).toBe(true);

    let disposed = 0;
    registry.trackDisposable(() => { disposed++; });
    registry.trackDisposable({ dispose() { disposed++; } });
    registry.dispose();
    expect(disposed).toBe(2);
  });

  it('reuses an existing getApps() entry when config has no options', () => {
    const app = makeApp('reused');
    const registry = new FirebaseAppRegistry();
    const resolved = registry.initializeFromConfig('reused', {});
    expect(resolved).toBe(app);
    expect(registry.getApp('reused')).toBe(app);
  });

  it('throws a friendly error when nothing can be resolved', () => {
    const registry = new FirebaseAppRegistry();
    expect(() => registry.initializeFromConfig('never-configured', {}))
      .toThrowError(/Could not resolve Firebase configuration/);
  });
});

describe('FirebaseConfiguration', () => {
  it('rejects reserved names in withApp', () => {
    const config = FirebaseConfiguration.configure({ apiKey: 'x', projectId: 'p' });
    expect(() => config.withApp('default', { apiKey: 'x' })).toThrowError(/reserved/);
    expect(() => config.withApp(DEFAULT_APP_NAME, { apiKey: 'x' })).toThrowError(/reserved/);
  });

  it('registers the default app through app tasks', async () => {
    const container = DI.createContainer();
    container.register(FirebaseConfiguration.configure({ apiKey: 'x', projectId: 'p' }));

    for (const task of container.get(all(IAppTask))) {
      if (task.slot === 'creating') {
        await task.run();
      }
    }

    const app = container.get(IFirebaseApp);
    createdApps.push(app);
    expect(app.name).toBe(DEFAULT_APP_NAME);
    expect(container.get(IFirebaseAppRegistry).getApp()).toBe(app);
    expect(getApps().some(a => a.name === DEFAULT_APP_NAME)).toBe(true);
    expect(getApp()).toBe(app);

    for (const task of container.get(all(IAppTask))) {
      if (task.slot === 'deactivating') {
        await task.run();
      }
    }
  });
});
