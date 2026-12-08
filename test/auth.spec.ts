import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, getApps } from 'firebase/app';
import { createFixture } from '@aurelia/testing';
import { tasksSettled } from '@aurelia/runtime';
import { bindable, customElement } from '@aurelia/runtime-html';
import * as authMock from './mocks/auth';

vi.mock('firebase/auth', () => import('./mocks/auth'));

import { FirebaseConfiguration } from '../src/core/configuration';
import { authUser } from '../src/auth/auth-decorator';
import { IAuthService } from '../src/auth/interfaces';
import { IFirebaseApp, IFirebaseAppRegistry } from '../src/core/interfaces';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };
const config = () => FirebaseConfiguration.configure(options);

beforeEach(() => {
  authMock.__reset();
});

afterEach(async () => {
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('AuthService', () => {
  it('starts loading and resolves ready on the first auth event', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const authService = container.get(IAuthService);
    expect(authService.isLoading).toBe(true);
    expect(authService.isAuthenticated).toBe(false);
    expect(authService.user).toBeNull();

    const auth = authMock.getAuth(container.get(IFirebaseApp));
    const user = authMock.makeUser({ displayName: 'Ada' });
    authMock.emitUser(auth, user);

    expect(authService.isLoading).toBe(false);
    expect(authService.isAuthenticated).toBe(true);
    expect(authService.user).toBe(user);
    await expect(authService.ready).resolves.toBe(user);
    await stop(true);
  });

  it('publishes idToken and claims after getIdTokenResult resolves', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const authService = container.get(IAuthService);
    const auth = authMock.getAuth(container.get(IFirebaseApp));
    authMock.emitUser(auth, authMock.makeUser({ claims: { admin: true } }));
    await vi.waitFor(() => expect(authService.idToken).toBe('mock-id-token'));
    expect(authService.claims).toEqual({ admin: true });
    await stop(true);
  });

  it('keeps claims null when sign-out wins the token race', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const authService = container.get(IAuthService);
    const auth = authMock.getAuth(container.get(IFirebaseApp));

    const pending = deferred<{ token: string; claims: Record<string, unknown> }>();
    const user = authMock.makeUser({ getIdTokenResult: vi.fn(() => pending.promise) });
    authMock.emitUser(auth, user);
    authMock.emitUser(auth, null); // sign out before the token resolves
    pending.resolve({ token: 'stale', claims: { admin: true } });
    await pending.promise.then(() => Promise.resolve());

    expect(authService.user).toBeNull();
    expect(authService.idToken).toBeNull();
    expect(authService.claims).toBeNull();
    await stop(true);
  });

  it('delegates sign-in/out methods to the auth SDK', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const authService = container.get(IAuthService);
    const auth = authMock.getAuth(container.get(IFirebaseApp));

    await authService.signInWithEmail('a@b.c', 'pw');
    expect(authMock.signInWithEmailAndPassword).toHaveBeenCalledWith(auth, 'a@b.c', 'pw');
    expect(authService.isAuthenticated).toBe(true);

    await authService.signInWithGoogle(['profile', 'email']);
    const provider = authMock.signInWithPopup.mock.calls.at(-1)![1] as authMock.GoogleAuthProvider;
    expect(provider).toBeInstanceOf(authMock.GoogleAuthProvider);
    expect(provider.scopes).toEqual(['profile', 'email']);

    await authService.signInAnonymously();
    expect(authMock.signInAnonymously).toHaveBeenCalledWith(auth);

    await authService.signUpWithEmail('n@e.w', 'pw2');
    expect(authMock.createUserWithEmailAndPassword).toHaveBeenCalledWith(auth, 'n@e.w', 'pw2');

    await authService.sendPasswordReset('a@b.c');
    expect(authMock.sendPasswordResetEmail).toHaveBeenCalledWith(auth, 'a@b.c');

    await authService.signOut();
    expect(authMock.signOut).toHaveBeenCalledWith(auth);
    expect(authService.user).toBeNull();
    await stop(true);
  });

  it('supports named apps via forApp', async () => {
    const { container, started, stop } = createFixture(
      '<div></div>', class {},
      [config().withApp('admin', { apiKey: 'k2', projectId: 'p2', appId: 'x' })],
    );
    await started;
    const authService = container.get(IAuthService);
    const adminService = authService.forApp('admin');
    expect(adminService).not.toBe(authService);
    expect(authService.forApp()).toBe(authService);
    expect(authService.forApp('default')).toBe(authService);

    const registry = container.get(IFirebaseAppRegistry);
    const adminAuth = authMock.getAuth(registry.getApp('admin'));
    const adminUser = authMock.makeUser({ email: 'admin@x' });
    authMock.emitUser(adminAuth, adminUser);

    expect(adminService.user).toBe(adminUser);
    expect(authService.user).toBeNull();
    await stop(true);
  });

  it('subscribe emits current state immediately and stops on dispose', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const authService = container.get(IAuthService);
    const seen: unknown[] = [];
    const sub = authService.subscribe(s => seen.push(s));
    expect(seen).toHaveLength(1);
    expect((seen[0] as { isLoading: boolean }).isLoading).toBe(true);

    const auth = authMock.getAuth(container.get(IFirebaseApp));
    authMock.emitUser(auth, authMock.makeUser());
    expect(seen).toHaveLength(2);

    sub.dispose();
    authMock.emitUser(auth, null);
    expect(seen).toHaveLength(2);
    await stop(true);
  });
});

describe('@authUser decorator', () => {
  it('binds the raw user and updates on auth changes', async () => {
    class Vm {
      @authUser() public user: { displayName?: string } | null = null;
    }
    const { appHost, component, container, started, stop } = createFixture(
      '<div>${user === null ? "signed-out" : user?.displayName}</div>', Vm, [config()],
    );
    await started;
    expect(appHost.textContent).toContain('signed-out');

    const auth = authMock.getAuth(container.get(IFirebaseApp));
    authMock.emitUser(auth, authMock.makeUser({ displayName: 'Grace' }));
    await tasksSettled();
    expect(appHost.textContent).toContain('Grace');
    expect((component.user as { displayName: string }).displayName).toBe('Grace');

    await stop(true);
    authMock.emitUser(auth, authMock.makeUser({ displayName: 'Late' }));
    expect((component.user as { displayName: string }).displayName).toBe('Grace');
  });

  it('supports a selector projection', async () => {
    class Vm {
      @authUser((user: import('firebase/auth').User | null) => user?.displayName ?? 'Guest')
      public name = '';
    }
    const { appHost, container, started, stop } = createFixture('<div>Hello ${name}</div>', Vm, [config()]);
    await started;
    expect(appHost.textContent).toContain('Hello Guest');

    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser({ displayName: 'Hopper' }));
    await tasksSettled();
    expect(appHost.textContent).toContain('Hello Hopper');
    await stop(true);
  });
});

@customElement({ name: 'user-card', template: '<b>${heading}</b>' })
class UserCard {
  @bindable public user: { displayName?: string } | null = null;
  public get heading(): string {
    return this.user?.displayName ?? 'anon';
  }
}

describe('.auth binding command', () => {
  it('binds textcontent against the auth scope', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div textcontent.auth="user.displayName"></div>', class {}, [config()],
    );
    await started;
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser({ displayName: 'Cmd' }));
    await tasksSettled();
    expect(appHost.querySelector('div')?.textContent).toBe('Cmd');
    await stop(true);
  });

  it('toggles if.auth on isAuthenticated', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div if.auth="isAuthenticated">secret</div>', class {}, [config()],
    );
    await started;
    expect(appHost.textContent).not.toContain('secret');
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser());
    await tasksSettled();
    expect(appHost.textContent).toContain('secret');
    await stop(true);
  });

  it('resolves component state through $parent', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div textcontent.auth="$parent.greeting + \':\' + user.displayName"></div>',
      class { public greeting = 'hi'; },
      [config()],
    );
    await started;
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser({ displayName: 'P' }));
    await tasksSettled();
    expect(appHost.querySelector('div')?.textContent).toBe('hi:P');
    await stop(true);
  });

  it('binds shorthand to a custom element bindable', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<user-card user.auth></user-card>', class {}, [config(), UserCard],
    );
    await started;
    expect(appHost.textContent).toContain('anon');
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser({ displayName: 'Shorty' }));
    await tasksSettled();
    expect(appHost.textContent).toContain('Shorty');
    await stop(true);
  });

  it('reads the named app with the :appName part', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div textcontent.auth:admin="user.email"></div>', class {},
      [config().withApp('admin', { apiKey: 'k2', projectId: 'p2', appId: 'x' })],
    );
    await started;
    const registry = container.get(IFirebaseAppRegistry);
    authMock.emitUser(authMock.getAuth(registry.getApp('admin')), authMock.makeUser({ email: 'admin@x' }));
    await tasksSettled();
    expect(appHost.querySelector('div')?.textContent).toBe('admin@x');
    await stop(true);
  });
});

describe('& auth binding behavior', () => {
  it('evaluates interpolations in the auth scope', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div>${user.displayName & auth}</div>', class {}, [config()],
    );
    await started;
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser({ displayName: 'Interp' }));
    await tasksSettled();
    expect(appHost.textContent).toContain('Interp');
    await stop(true);
  });

  it('works on if.bind', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div if.bind="isAuthenticated & auth">member</div>', class {}, [config()],
    );
    await started;
    expect(appHost.textContent).not.toContain('member');
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser());
    await tasksSettled();
    expect(appHost.textContent).toContain('member');
    await stop(true);
  });

  it('works on <let> bindings', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<let u.bind="user & auth"></let><div>${u.email}</div>', class {}, [config()],
    );
    await started;
    authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), authMock.makeUser({ email: 'let@x' }));
    await tasksSettled();
    expect(appHost.textContent).toContain('let@x');
    await stop(true);
  });

  it('targets a named app via & auth:\'appName\'', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<div>${user.email & auth:\'admin\'}</div>', class {},
      [config().withApp('admin', { apiKey: 'k2', projectId: 'p2', appId: 'x' })],
    );
    await started;
    const registry = container.get(IFirebaseAppRegistry);
    authMock.emitUser(authMock.getAuth(registry.getApp('admin')), authMock.makeUser({ email: 'bb@x' }));
    await tasksSettled();
    expect(appHost.textContent).toContain('bb@x');
    await stop(true);
  });
});
