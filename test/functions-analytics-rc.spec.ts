import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, getApps } from 'firebase/app';
import { createFixture } from '@aurelia/testing';
import * as functionsMock from './mocks/functions';
import * as analyticsMock from './mocks/analytics';
import * as remoteConfigMock from './mocks/remote-config';

vi.mock('firebase/functions', () => import('./mocks/functions'));
vi.mock('firebase/analytics', () => import('./mocks/analytics'));
vi.mock('firebase/remote-config', () => import('./mocks/remote-config'));

import { FirebaseConfiguration } from '../src/core/configuration';
import { callable } from '../src/functions/functions-decorator';
import { IFunctionsService } from '../src/functions/interfaces';
import { IAnalyticsService } from '../src/analytics/interfaces';
import { IRemoteConfigService } from '../src/remote-config/interfaces';
import { remoteConfigValue } from '../src/remote-config/remote-config-decorator';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };
const config = () => FirebaseConfiguration.configure(options);

beforeEach(() => {
  functionsMock.__reset();
  analyticsMock.__reset();
  remoteConfigMock.__reset();
});

afterEach(async () => {
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

describe('FunctionsService', () => {
  it('call invokes the callable and unwraps .data', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFunctionsService);
    functionsMock.__onCall('hello', data => ({ greeting: `hi ${(data as { name: string }).name}` }));

    await expect(service.call('hello', { name: 'world' })).resolves.toEqual({ greeting: 'hi world' });
    expect(functionsMock.httpsCallable).toHaveBeenCalledWith(expect.anything(), 'hello', {});
    await stop(true);
  });

  it('callable returns a reusable invoker honouring options', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFunctionsService);
    functionsMock.__onCall('compute', () => 42);
    const fn = service.callable<number, number>('compute', { timeout: 5000 });
    await expect(fn(7)).resolves.toBe(42);
    await expect(fn(8)).resolves.toBe(42);
    expect(functionsMock.httpsCallable).toHaveBeenCalledWith(expect.anything(), 'compute', { timeout: 5000 });
    expect(functionsMock.__callLog.map(c => c.data)).toEqual([7, 8]);
    await stop(true);
  });

  it('connects the functions emulator when configured', async () => {
    const { container, started, stop } = createFixture(
      '<div></div>', class {},
      [FirebaseConfiguration.configure({ config: options, emulators: { functions: { host: '0.0.0.0', port: 5555 } } })],
    );
    await started;
    const functions = container.get(IFunctionsService).getFunctions();
    expect(functionsMock.connectFunctionsEmulator).toHaveBeenCalledWith(functions, '0.0.0.0', 5555);
    await stop(true);
  });
});

describe('@callable decorator', () => {
  it('binds a component field to the callable', async () => {
    class Vm {
      @callable<{ x: number }, string>('transform') public transform!: (d?: { x: number }) => Promise<string>;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    functionsMock.__onCall('transform', () => 'result');
    expect(typeof component.transform).toBe('function');
    await expect(component.transform({ x: 1 })).resolves.toBe('result');
    expect(functionsMock.__callLog).toEqual([{ name: 'transform', data: { x: 1 } }]);
    await stop(true);
    expect(component.transform).toBeUndefined();
  });
});

describe('AnalyticsService', () => {
  it('delegates to the analytics SDK', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IAnalyticsService);
    const analytics = service.getAnalytics();

    service.logEvent('signup', { plan: 'pro' });
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(analytics, 'signup', { plan: 'pro' });

    service.setUserId('u1');
    expect(analyticsMock.setUserId).toHaveBeenCalledWith(analytics, 'u1');

    service.setUserProperties({ tier: 'gold' });
    expect(analyticsMock.setUserProperties).toHaveBeenCalledWith(analytics, { tier: 'gold' });

    service.trackPageView('/home', 'Home');
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(analytics, 'page_view', expect.objectContaining({
      page_path: '/home',
      page_title: 'Home',
    }));
    await stop(true);
  });

  it('no-ops gracefully when analytics is unavailable', async () => {
    analyticsMock.__setGetAnalyticsThrows(true);
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IAnalyticsService);
    expect(service.getAnalytics()).toBeNull();
    expect(() => {
      service.logEvent('x');
      service.setUserId('u');
      service.setUserProperties({});
    }).not.toThrow();
    expect(analyticsMock.logEvent).not.toHaveBeenCalled();
    await stop(true);
  });
});

describe('firebase-analytics / fb-track custom attribute', () => {
  it('logs the event on click and removes the listener on detaching', async () => {
    const { appHost, container, started, stop, trigger } = createFixture(
      '<button fb-track="signup_click">Go</button>', class {}, [config()],
    );
    await started;
    const analytics = container.get(IAnalyticsService).getAnalytics();
    trigger.click('button');
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(analytics, 'signup_click', undefined);

    await stop(true);
    appHost.querySelector('button')?.dispatchEvent(new window.Event('click'));
    expect(analyticsMock.logEvent).toHaveBeenCalledTimes(1);
  });

  it('supports bound params and custom event names', async () => {
    const { container, started, stop, trigger } = createFixture(
      '<button firebase-analytics="value: purchase; params.bind: { plan: \'pro\' }; event: mouseover">Buy</button>',
      class {},
      [config()],
    );
    await started;
    const analytics = container.get(IAnalyticsService).getAnalytics();
    trigger('button', 'mouseover');
    expect(analyticsMock.logEvent).toHaveBeenCalledWith(analytics, 'purchase', { plan: 'pro' });
    await stop(true);
  });
});

describe('RemoteConfigService', () => {
  it('reads typed values with sensible defaults', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    remoteConfigMock.__setValue('feature_flag', true);
    remoteConfigMock.__setValue('max_items', 25);
    remoteConfigMock.__setValue('label', 'hello');
    remoteConfigMock.__setValue('settings', '{"a":1}');
    remoteConfigMock.__setValue('broken_json', '{oops');

    const service = container.get(IRemoteConfigService);
    expect(service.getBoolean('feature_flag')).toBe(true);
    expect(service.getNumber('max_items')).toBe(25);
    expect(service.getString('label')).toBe('hello');
    expect(service.getJSON('settings')).toEqual({ a: 1 });
    expect(service.getJSON('broken_json', { f: true })).toEqual({ f: true });
    expect(service.getJSON('missing', 'fb')).toBe('fb');
    expect(service.getAll()).toHaveProperty('label');
    await stop(true);
  });

  it('notifies subscribers when fetchAndActivate activates', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IRemoteConfigService);
    const notified = vi.fn();
    const sub = service.subscribe(notified);

    remoteConfigMock.__setValue('v', 'new');
    await expect(service.fetchAndActivate()).resolves.toBe(true);
    expect(notified).toHaveBeenCalledOnce();
    expect(service.getString('v')).toBe('new');

    sub.dispose();
    await service.fetchAndActivate();
    expect(notified).toHaveBeenCalledTimes(1);
    await stop(true);
  });
});

describe('@remoteConfigValue decorator', () => {
  it('reads typed values and updates after fetchAndActivate', async () => {
    class Vm {
      @remoteConfigValue('label') public label = '';
      @remoteConfigValue('count', { type: 'number' }) public count = 0;
      @remoteConfigValue('enabled', { type: 'boolean' }) public enabled = false;
      @remoteConfigValue('conf', { type: 'json', fallback: {} }) public conf: object = {};
    }
    remoteConfigMock.__setValue('label', 'initial');
    remoteConfigMock.__setValue('count', 3);
    remoteConfigMock.__setValue('enabled', true);
    remoteConfigMock.__setValue('conf', '{"x":1}');

    const { component, container, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    expect(component.label).toBe('initial');
    expect(component.count).toBe(3);
    expect(component.enabled).toBe(true);
    expect(component.conf).toEqual({ x: 1 });

    remoteConfigMock.__setValue('label', 'updated');
    remoteConfigMock.__setValue('count', 9);
    await container.get(IRemoteConfigService).fetchAndActivate();
    expect(component.label).toBe('updated');
    expect(component.count).toBe(9);
    await stop(true);
  });
});
