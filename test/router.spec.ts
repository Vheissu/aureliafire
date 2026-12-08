import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, DI, Registration, type IContainer } from '@aurelia/kernel';
import { IAppTask, ILifecycleHooks } from '@aurelia/runtime-html';
import { route, RouterConfiguration, IRouter, IRouterEvents } from '@aurelia/router';
import { deleteApp, getApps } from 'firebase/app';
import { createFixture } from '@aurelia/testing';
import * as authMock from './mocks/auth';
import * as analyticsMock from './mocks/analytics';

vi.mock('firebase/auth', () => import('./mocks/auth'));
vi.mock('firebase/analytics', () => import('./mocks/analytics'));

import { FirebaseConfiguration } from '../src/core/configuration';
import {
  authGuard,
  customClaims,
  emailVerified,
  hasCustomClaim,
  redirectLoggedInTo,
  redirectUnauthorizedTo,
  requireAuth,
  requireClaim,
  requireGuest,
} from '../src/router/auth-guard';
import { FirebaseRouterAnalytics } from '../src/router/analytics-tracking';
import { IAuthService } from '../src/auth/interfaces';
import { IFirebaseApp, IFirebaseAppRegistry } from '../src/core/interfaces';
import type { IRegistry } from '@aurelia/kernel';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };
const config = () => FirebaseConfiguration.configure(options);

beforeEach(() => {
  authMock.__reset();
  analyticsMock.__reset();
});

afterEach(async () => {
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

async function boot(...registrations: (IRegistry | object)[]): Promise<IContainer> {
  const container = DI.createContainer();
  container.register(...registrations as IRegistry[]);
  await runTasks(container, 'creating');
  return container;
}

interface GuardHook { canLoad: (vm: object, params: object, next: object, current: object | null) => Promise<boolean | string> }

function guardHook(container: IContainer, registry: IRegistry): GuardHook {
  container.register(registry);
  const hooks = container.get(all(ILifecycleHooks)) as GuardHook[];
  return hooks[hooks.length - 1];
}

function signIn(container: IContainer, userOverrides: Record<string, unknown> = {}): object {
  container.get(IAuthService); // subscribe before emitting — the mock doesn't replay current state
  const user = authMock.makeUser(userOverrides);
  authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), user);
  return user;
}

function signOut(container: IContainer): void {
  container.get(IAuthService); // subscribe before emitting — the mock doesn't replay current state
  authMock.emitUser(authMock.getAuth(container.get(IFirebaseApp)), null);
}

const stubRoute = {} as never;

describe('authGuard pipes', () => {
  it('defaults to requiring a signed-in user', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard());
    signOut(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(false);
    signIn(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(true);
  });

  it('redirectUnauthorizedTo redirects anonymous users', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard(redirectUnauthorizedTo('/login')));
    signOut(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/login');
    signIn(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(true);
  });

  it('redirectLoggedInTo redirects signed-in users', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard(redirectLoggedInTo('/dashboard')));
    signIn(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/dashboard');
    signOut(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(true);
  });

  it('emailVerified gates on user.emailVerified', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard(emailVerified('/verify')));
    signIn(container, { emailVerified: false });
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/verify');
    signIn(container, { emailVerified: true });
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(true);
  });

  it('hasCustomClaim checks ID token claims', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard(hasCustomClaim('admin', '/forbidden')));
    signIn(container, { claims: { admin: true } });
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(true);
    signIn(container, { claims: {} });
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/forbidden');
  });

  it('customClaims runs a predicate over claims + user', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard(customClaims(
      async (claims, user) => claims?.tier === 'gold' && user?.emailVerified === true,
      '/upgrade',
    )));
    signIn(container, { claims: { tier: 'gold' }, emailVerified: true });
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe(true);
    signIn(container, { claims: { tier: 'silver' }, emailVerified: true });
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/upgrade');
  });

  it('runs chained pipes in order and stops at the first non-true result', async () => {
    const container = await boot(config());
    const order: string[] = [];
    const hook = guardHook(container, authGuard([
      (user) => (order.push('p1'), user != null ? true : '/login'),
      async () => (order.push('p2'), '/forbidden' as const),
      () => (order.push('p3'), true),
    ]));
    signOut(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/login');
    expect(order).toEqual(['p1']);

    order.length = 0;
    signIn(container);
    expect(await hook.canLoad({}, stubRoute, stubRoute, null)).toBe('/forbidden');
    expect(order).toEqual(['p1', 'p2']);
  });

  it('awaits authService.ready before evaluating pipes', async () => {
    const container = await boot(config());
    const hook = guardHook(container, authGuard());
    // no auth event yet: ready is pending, canLoad must wait
    const pending = hook.canLoad({}, stubRoute, stubRoute, null);
    let settled = false;
    void pending.then(() => { settled = true; });
    await new Promise(r => setTimeout(r, 10));
    expect(settled).toBe(false);
    signIn(container);
    expect(await pending).toBe(true);
    expect(settled).toBe(true);
  });

  it('creates a fresh hook per container (no state leak)', async () => {
    const registry = authGuard();
    const c1 = await boot(config());
    const c2 = await boot(config());
    const h1 = guardHook(c1, registry);
    const h2 = guardHook(c2, registry);
    expect(h1).not.toBe(h2);

    // sign in before spying: the helpers resolve IAuthService themselves
    signIn(c1);
    signIn(c2);
    const get1 = vi.spyOn(c1, 'get');
    const get2 = vi.spyOn(c2, 'get');
    await h1.canLoad({}, stubRoute, stubRoute, null);
    expect(get1.mock.calls.some(([key]) => key === IAuthService)).toBe(true);
    expect(get2.mock.calls.some(([key]) => key === IAuthService)).toBe(false);
  });
});

class Home { public static $au = { type: 'custom-element', name: 'home-page', template: '<b>home-page</b>' }; }
class Login { public static $au = { type: 'custom-element', name: 'login-page', template: '<b>login-page</b>' }; }
@requireAuth('/login')
class Dashboard { public static $au = { type: 'custom-element', name: 'dash-page', template: '<b>dashboard-page</b>' }; }
@requireGuest('/dashboard')
class Welcome { public static $au = { type: 'custom-element', name: 'welcome-page', template: '<b>welcome-page</b>' }; }
@requireClaim('admin', '/forbidden')
class Admin { public static $au = { type: 'custom-element', name: 'admin-page', template: '<b>admin-page</b>' }; }
class Forbidden { public static $au = { type: 'custom-element', name: 'forbidden-page', template: '<b>forbidden-page</b>' }; }

@route({
  routes: [
    { path: ['', 'home'], component: Home },
    { path: 'login', component: Login },
    { path: 'dashboard', component: Dashboard },
    { path: 'welcome', component: Welcome },
    { path: 'admin', component: Admin },
    { path: 'forbidden', component: Forbidden },
  ],
})
class RouterApp {}

const routerDeps = [RouterConfiguration.customize({ historyStrategy: 'none' })];

describe('router integration', () => {
  it('@requireAuth redirects anonymous navigation and allows signed-in', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<au-viewport></au-viewport>', RouterApp, [...routerDeps, config()],
    );
    await started;
    const router = container.get(IRouter);
    signOut(container);

    await router.load('dashboard');
    expect(appHost.textContent).toContain('login-page');

    signIn(container);
    await router.load('dashboard');
    expect(appHost.textContent).toContain('dashboard-page');
    await stop(true);
  });

  it('@requireGuest redirects signed-in users', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<au-viewport></au-viewport>', RouterApp, [...routerDeps, config()],
    );
    await started;
    const router = container.get(IRouter);
    signIn(container);

    await router.load('welcome');
    expect(appHost.textContent).toContain('dashboard-page');
    await stop(true);
  });

  it('@requireClaim allows matching claims and redirects others', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<au-viewport></au-viewport>', RouterApp, [...routerDeps, config()],
    );
    await started;
    const router = container.get(IRouter);

    signIn(container, { claims: {} });
    await router.load('admin');
    expect(appHost.textContent).toContain('forbidden-page');

    signIn(container, { claims: { admin: true } });
    await router.load('admin');
    expect(appHost.textContent).toContain('admin-page');
    await stop(true);
  });

  it('does not leak container state across fixtures sharing a decorated class', async () => {
    const fx1 = createFixture('<au-viewport></au-viewport>', RouterApp, [...routerDeps, config()]);
    await fx1.started;
    signIn(fx1.container);
    await fx1.container.get(IRouter).load('dashboard');
    expect(fx1.appHost.textContent).toContain('dashboard-page');

    // a second fixture using the same @requireAuth class must get its own hook
    const fx2 = createFixture('<au-viewport></au-viewport>', RouterApp, [...routerDeps, config()]);
    await fx2.started;
    signOut(fx2.container);
    await fx2.container.get(IRouter).load('dashboard');
    expect(fx2.appHost.textContent).toContain('login-page');

    // stop fx2: its AuthService is disposed and frozen at user=null.
    // If fx1's guard resolved from fx2's container it would redirect to login.
    await fx2.stop(true);
    signIn(fx1.container);
    await fx1.container.get(IRouter).load('home');
    await fx1.container.get(IRouter).load('dashboard');
    expect(fx1.appHost.textContent).toContain('dashboard-page');

    await fx1.stop(true);
  });
});

describe('FirebaseRouterAnalytics', () => {
  it('tracks page views on navigation-end with a real router', async () => {
    const { container, started, stop } = createFixture(
      '<au-viewport></au-viewport>', RouterApp, [...routerDeps, config(), FirebaseRouterAnalytics],
    );
    await started;
    signIn(container);
    const router = container.get(IRouter);
    await router.load('dashboard');
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(
      expect.anything(),
      'page_view',
      expect.objectContaining({ page_path: expect.stringContaining('dashboard') }),
    );
    await stop(true);
  });

  it('supports a custom mapEvent and skips null results', async () => {
    const { container, started, stop } = createFixture(
      '<au-viewport></au-viewport>', RouterApp,
      [...routerDeps, config(), FirebaseRouterAnalytics.configure({
        mapEvent: event =>
          event.finalInstructions.toPath().includes('dashboard')
            ? { pagePath: '/mapped', pageTitle: 'Mapped' }
            : null,
      })],
    );
    await started;
    signIn(container);
    const router = container.get(IRouter);

    await router.load('login');
    expect(analyticsMock.logEvent).not.toHaveBeenCalled();

    await router.load('dashboard');
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(
      expect.anything(),
      'page_view',
      expect.objectContaining({ page_path: '/mapped', page_title: 'Mapped' }),
    );
    await stop(true);
  });

  it('registers its subscription as a disposable on the registry', async () => {
    const events: { cb?: (event: unknown) => void; dispose?: ReturnType<typeof vi.fn> } = {};
    const fakeEvents = {
      subscribe: vi.fn((_channel: string, cb: (event: unknown) => void) => {
        events.cb = cb;
        events.dispose = vi.fn();
        return { dispose: events.dispose };
      }),
    };

    const fakeRouter = { options: { _urlParser: {} } };
    const container = await boot(
      config(),
      Registration.instance(IRouterEvents, fakeEvents),
      Registration.instance(IRouter, fakeRouter),
      FirebaseRouterAnalytics,
    );
    const registry = container.get(IFirebaseAppRegistry);
    const trackSpy = vi.spyOn(registry, 'trackDisposable');
    await runTasks(container, 'activated');

    expect(fakeEvents.subscribe).toHaveBeenCalledWith('au:router:navigation-end', expect.any(Function));
    expect(trackSpy).toHaveBeenCalled();

    events.cb?.({ finalInstructions: { toUrl: () => '/unit-path' } });
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(
      expect.anything(), 'page_view', expect.objectContaining({ page_path: '/unit-path' }),
    );

    registry.dispose();
    expect(events.dispose).toHaveBeenCalled();
  });
});
