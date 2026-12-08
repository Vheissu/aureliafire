import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, getApps } from 'firebase/app';
import { createFixture } from '@aurelia/testing';
import { tasksSettled } from '@aurelia/runtime';
import { bindable, customElement } from '@aurelia/runtime-html';
import * as dbMock from './mocks/database';

vi.mock('firebase/database', () => import('./mocks/database'));

import { FirebaseConfiguration } from '../src/core/configuration';
import { rtdbList, rtdbValue } from '../src/database/database-decorators';
import { IDatabaseService } from '../src/database/interfaces';
import { IFirebaseAppRegistry } from '../src/core/interfaces';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };
const config = () => FirebaseConfiguration.configure(options);

beforeEach(() => {
  dbMock.__reset();
});

afterEach(async () => {
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

describe('DatabaseService', () => {
  it('getValue returns the stored value or null', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IDatabaseService);
    dbMock.__store.set('settings/theme', 'dark');
    expect(await service.getValue('settings/theme')).toBe('dark');
    expect(await service.getValue('settings/missing')).toBeNull();
    await stop(true);
  });

  it('set/update/push/remove delegate to the SDK', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IDatabaseService);

    await service.set('users/u1', { name: 'One' });
    expect(dbMock.set).toHaveBeenCalledWith(expect.objectContaining({ path: 'users/u1' }), { name: 'One' });

    await service.update('users/u1', { age: 30 });
    expect(dbMock.update).toHaveBeenCalledWith(expect.objectContaining({ path: 'users/u1' }), { age: 30 });

    const pushed = await service.push('users', { name: 'New' });
    expect(dbMock.push).toHaveBeenCalledOnce();
    expect((pushed as unknown as { key: string }).key).toMatch(/^-mock-push-/);

    await service.remove('users/u1');
    expect(dbMock.remove).toHaveBeenCalledWith(expect.objectContaining({ path: 'users/u1' }));
    await stop(true);
  });

  it('liveValue streams values and reports errors', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IDatabaseService);
    const onError = vi.fn();
    const live = service.liveValue<string>('status', { defaultValue: 'boot', onError });
    expect(live.loading).toBe(true);
    expect(live.data).toBe('boot');

    dbMock.emitValue('status', 'online');
    expect(live.loading).toBe(false);
    expect(live.data).toBe('online');

    const err = new Error('denied');
    dbMock.emitError('status', err);
    expect(live.error).toBe(err);
    expect(onError).toHaveBeenCalledWith(err);

    live.unsubscribe();
    expect(dbMock.__listeners).toHaveLength(0);
    await stop(true);
  });

  it('liveList preserves order and attaches keyField', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IDatabaseService);
    const live = service.liveList<{ msg: string; key?: string }>('rooms/r1/messages');

    dbMock.emitList('rooms/r1/messages', [['k2', { msg: 'two' }], ['k1', { msg: 'one' }]]);
    expect(live.loading).toBe(false);
    // forEach ordering follows Object.fromEntries order — insertion order preserved
    expect(live.data.map(d => d.key)).toEqual(['k2', 'k1']);
    expect(live.data.map(d => d.msg)).toEqual(['two', 'one']);

    const noKeys = service.liveList<{ msg: string }>('rooms/r1/messages', { keyField: false });
    dbMock.emitList('rooms/r1/messages', [['k2', { msg: 'two' }]]);
    expect(noKeys.data[0]).toEqual({ msg: 'two' });
    await stop(true);
  });
});

describe('@rtdbValue decorator', () => {
  it('binds a static path', async () => {
    class Vm {
      @rtdbValue<string>('status') public status: string | null = null;
    }
    const { appHost, started, stop } = createFixture('<div>${status ?? "n/a"}</div>', Vm, [config()]);
    await started;
    dbMock.emitValue('status', 'live');
    await tasksSettled();
    expect(appHost.textContent).toContain('live');
    await stop(true);
  });

  it('follows a reactive path and cleans up', async () => {
    class Vm {
      public roomId = 'r1';
      @rtdbValue((vm: Vm) => vm.roomId ? `rooms/${vm.roomId}/topic` : null)
      public topic: string | null = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    dbMock.emitValue('rooms/r1/topic', 'first');
    expect(component.topic).toBe('first');

    component.roomId = 'r2';
    await tasksSettled();
    expect(dbMock.__listeners.map(l => l.path)).toEqual(['rooms/r2/topic']);
    dbMock.emitValue('rooms/r2/topic', 'second');
    expect(component.topic).toBe('second');

    dbMock.emitValue('rooms/r1/topic', 'stale');
    expect(component.topic).toBe('second');
    await stop(true);
  });
});

describe('@rtdbList decorator', () => {
  it('maps children into an array with keys', async () => {
    class Vm {
      @rtdbList<{ msg: string }>('rooms/r1/messages') public messages: { msg: string; key?: string }[] = [];
    }
    const { appHost, component, started, stop } = createFixture(
      '<div repeat.for="m of messages">${m.key}:${m.msg};</div>', Vm, [config()],
    );
    await started;
    dbMock.emitList('rooms/r1/messages', [['a', { msg: 'hi' }], ['b', { msg: 'yo' }]]);
    await tasksSettled();
    expect(appHost.textContent).toContain('a:hi;');
    expect(appHost.textContent).toContain('b:yo;');
    expect(component.messages[1].key).toBe('b');
    await stop(true);
  });

  it('honours keyField and defaultValue', async () => {
    class Vm {
      @rtdbList<{ msg: string }>('empty', { keyField: 'id', defaultValue: [{ msg: 'seed' }] })
      public items: { msg: string; id?: string }[] = [];
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    dbMock.emitList('empty', [['k1', { msg: 'm' }]]);
    expect(component.items[0].id).toBe('k1');
    dbMock.emitList('empty', []);
    expect(component.items).toEqual([{ msg: 'seed' }]);
    await stop(true);
  });
});

@customElement({ name: 'rtdb-text', template: '${text}' })
class RtdbText {
  @bindable public text: unknown = null;
}

@customElement({ name: 'rtdb-items', template: '<div repeat.for="i of items">${i.msg};</div>' })
class RtdbItems {
  @bindable public items: { msg?: string }[] = [];
}

describe('.rtdb and .rtdb-list binding commands', () => {
  it('binds a value path', async () => {
    const { appHost, started, stop } = createFixture(
      '<rtdb-text text.rtdb="\'status\'"></rtdb-text>', class {}, [config(), RtdbText],
    );
    await started;
    dbMock.emitValue('status', 'bound-value');
    await tasksSettled();
    expect(appHost.textContent).toContain('bound-value');
    await stop(true);
  });

  it('binds a list path via rtdb-list', async () => {
    const { appHost, started, stop } = createFixture(
      '<rtdb-items items.rtdb-list="\'rooms/r1/messages\'"></rtdb-items>', class {}, [config(), RtdbItems],
    );
    await started;
    dbMock.emitList('rooms/r1/messages', [['k', { msg: 'listed' }]]);
    await tasksSettled();
    expect(appHost.textContent).toContain('listed;');
    await stop(true);
  });

  it('re-subscribes on reactive path change', async () => {
    const { appHost, component, started, stop } = createFixture(
      '<rtdb-text text.rtdb="`rooms/${roomId}/topic`"></rtdb-text>',
      class { public roomId = 'r1'; },
      [config(), RtdbText],
    );
    await started;
    dbMock.emitValue('rooms/r1/topic', 'r1-topic');
    await tasksSettled();
    expect(appHost.textContent).toContain('r1-topic');

    component.roomId = 'r2';
    await tasksSettled();
    dbMock.emitValue('rooms/r2/topic', 'r2-topic');
    await tasksSettled();
    expect(appHost.textContent).toContain('r2-topic');
    await stop(true);
  });

  it('uses the named app via :appName', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<rtdb-text text.rtdb:secondary="\'status\'"></rtdb-text>', class {},
      [config().withApp('secondary', { apiKey: 'k2', projectId: 'p2', appId: 'x' }), RtdbText],
    );
    await started;
    const registry = container.get(IFirebaseAppRegistry);
    expect(dbMock.getDatabase).toHaveBeenCalledWith(registry.getApp('secondary'));
    dbMock.emitValue('status', 'named-app-value');
    await tasksSettled();
    expect(appHost.textContent).toContain('named-app-value');
    await stop(true);
  });
});
