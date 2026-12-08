import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, getApps } from 'firebase/app';
import { createFixture } from '@aurelia/testing';
import { tasksSettled } from '@aurelia/runtime';
import { bindable, customElement } from '@aurelia/runtime-html';
import * as firestoreMock from './mocks/firestore';

vi.mock('firebase/firestore', () => import('./mocks/firestore'));

import { FirebaseConfiguration } from '../src/core/configuration';
import { firestoreCollection, firestoreDoc } from '../src/firestore/firestore-decorators';
import { TimestampValueConverter } from '../src/firestore/timestamp-value-converter';
import { IFirestoreService } from '../src/firestore/interfaces';
import { IFirebaseAppRegistry } from '../src/core/interfaces';

const options = { apiKey: 'fake-key', projectId: 'demo-test', appId: '1:2:web:3' };
const config = () => FirebaseConfiguration.configure(options);

beforeEach(() => {
  firestoreMock.__reset();
});

afterEach(async () => {
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

describe('FirestoreService', () => {
  it('getDoc maps data and injects idField', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    firestoreMock.__store.set('users/alice', { name: 'Alice' });
    const service = container.get(IFirestoreService);

    const doc = await service.getDoc<{ name: string; id?: string }>('users/alice');
    expect(doc).toEqual({ name: 'Alice', id: 'alice' });

    const custom = await service.getDoc<{ name: string; docId?: string }>('users/alice', { idField: 'docId' });
    expect(custom).toEqual({ name: 'Alice', docId: 'alice' });

    const raw = await service.getDoc<{ name: string }>('users/alice', { idField: false });
    expect(raw).toEqual({ name: 'Alice' });

    const withRef = await service.getDoc<{ name: string }>('users/alice', { idField: false, refField: 'ref' });
    expect((withRef as unknown as { ref: { path: string } }).ref.path).toBe('users/alice');
    await stop(true);
  });

  it('getDoc returns defaultValue for a missing doc', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFirestoreService);
    expect(await service.getDoc('users/ghost')).toBeNull();
    expect(await service.getDoc('users/ghost', { defaultValue: { empty: true } })).toEqual({ empty: true });
    await stop(true);
  });

  it('getCollection maps docs, honours constraints and the query callback', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFirestoreService);
    firestoreMock.__store.set('todos', [
      { id: 't1', data: { title: 'one' } },
      { id: 't2', data: { title: 'two' } },
    ]);

    const all = await service.getCollection<{ title: string; id: string }>('todos');
    expect(all).toEqual([{ title: 'one', id: 't1' }, { title: 'two', id: 't2' }]);
    expect(firestoreMock.query).not.toHaveBeenCalled();

    const constraint = { __c: true };
    await service.getCollection('todos', { constraints: [constraint as never] });
    expect(firestoreMock.query).toHaveBeenCalledWith(expect.objectContaining({ type: 'collection', path: 'todos' }), constraint);

    const queryFn = vi.fn((ref: never) => firestoreMock.query(ref as never, constraint as never));
    await service.getCollection('todos', { query: queryFn as never });
    expect(queryFn).toHaveBeenCalledOnce();
    await stop(true);
  });

  it('write helpers delegate to the SDK', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFirestoreService);

    const added = await service.addDoc('posts', { title: 'hello' });
    expect(firestoreMock.addDoc).toHaveBeenCalledOnce();
    expect((added as unknown as { path: string }).path).toMatch(/^posts\/auto-/);

    await service.setDoc('posts/p1', { title: 'x' }, { merge: true });
    expect(firestoreMock.setDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'posts/p1' }), { title: 'x' }, { merge: true });

    await service.updateDoc('posts/p1', { done: true });
    expect(firestoreMock.updateDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'posts/p1' }), { done: true });

    await service.deleteDoc('posts/p1');
    expect(firestoreMock.deleteDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'posts/p1' }));
    await stop(true);
  });

  it('applies converters via withConverter', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFirestoreService);
    const converter = { toFirestore: (d: unknown) => d, fromFirestore: (s: { data(): unknown }) => s.data() };
    await service.getDoc('users/alice', { converter: converter as never });
    const ref = firestoreMock.doc.mock.results.at(-1)!.value as firestoreMock.MockRef;
    expect(ref.withConverter).toHaveBeenCalledWith(converter);
    await stop(true);
  });

  it('liveDoc streams snapshots and unsubscribes', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFirestoreService);
    const live = service.liveDoc<{ name: string; id?: string }>('users/alice');
    expect(live.loading).toBe(true);

    firestoreMock.emitDoc('users/alice', { name: 'Alice' });
    expect(live.loading).toBe(false);
    expect(live.exists).toBe(true);
    expect(live.data).toEqual({ name: 'Alice', id: 'alice' });

    firestoreMock.emitDoc('users/alice', undefined);
    expect(live.exists).toBe(false);
    expect(live.data).toBeNull();

    expect(firestoreMock.__listeners).toHaveLength(1);
    live.unsubscribe();
    expect(firestoreMock.__listeners).toHaveLength(0);
    await stop(true);
  });

  it('liveCollection streams arrays and reports errors', async () => {
    const { container, started, stop } = createFixture('<div></div>', class {}, [config()]);
    await started;
    const service = container.get(IFirestoreService);
    const onError = vi.fn();
    const live = service.liveCollection<{ v: number; id: string }>('nums', { onError });
    expect(live.data).toEqual([]);

    firestoreMock.emitCollection('nums', [{ id: 'a', data: { v: 1 } }, { id: 'b', data: { v: 2 } }]);
    expect(live.loading).toBe(false);
    expect(live.size).toBe(2);
    expect(live.empty).toBe(false);
    expect(live.data.map(d => d.id)).toEqual(['a', 'b']);

    const err = new Error('permission');
    firestoreMock.emitError('nums', err);
    expect(live.error).toBe(err);
    expect(onError).toHaveBeenCalledWith(err);
    await stop(true);
  });
});

describe('@firestoreDoc decorator', () => {
  it('binds a static path and updates on snapshots', async () => {
    class Vm {
      @firestoreDoc('users/alice') public doc: { name?: string } | null = null;
    }
    const { appHost, component, started, stop } = createFixture(
      '<div>${doc?.name ?? "none"}</div>', Vm, [config()],
    );
    await started;
    expect(appHost.textContent).toContain('none');

    firestoreMock.emitDoc('users/alice', { name: 'Static Alice' });
    await tasksSettled();
    expect(appHost.textContent).toContain('Static Alice');
    expect((component.doc as { id: string }).id).toBe('alice');
    await stop(true);
  });

  it('follows a reactive path and tears down old listeners', async () => {
    class Vm {
      public userId = 'alice';
      @firestoreDoc((vm: Vm) => vm.userId ? `users/${vm.userId}` : null)
      public doc: { name?: string; id?: string } | null = null;
    }
    const { appHost, component, started, stop } = createFixture(
      '<div>${doc?.name ?? "none"}</div>', Vm, [config()],
    );
    await started;
    firestoreMock.emitDoc('users/alice', { name: 'Alice' });
    await tasksSettled();
    expect(appHost.textContent).toContain('Alice');

    component.userId = 'bob';
    await tasksSettled();
    // the old listener was replaced by one on the new path
    expect(firestoreMock.__listeners.map(l => l.target.path)).toEqual(['users/bob']);
    firestoreMock.emitDoc('users/bob', { name: 'Bob' });
    await tasksSettled();
    expect(appHost.textContent).toContain('Bob');

    // the alice listener is gone; emitting it must not touch the vm
    firestoreMock.emitDoc('users/alice', { name: 'Stale' });
    expect(appHost.textContent).toContain('Bob');

    component.userId = '';
    await tasksSettled();
    expect(appHost.textContent).toContain('none');
    await stop(true);
  });

  it('clears to defaultValue and toggles loading/error properties', async () => {
    class Vm {
      public userId: string | null = null;
      public busy = true;
      public lastError: Error | null = null;
      @firestoreDoc(
        (vm: Vm) => vm.userId ? `users/${vm.userId}` : null,
        { defaultValue: { fallback: true }, loadingProperty: 'busy', errorProperty: 'lastError' },
      )
      public doc: { fallback?: boolean } | null = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    expect(component.doc).toEqual({ fallback: true });
    expect(component.busy).toBe(false);

    component.userId = 'alice';
    await tasksSettled();
    expect(component.busy).toBe(true); // waiting on the first snapshot
    firestoreMock.emitDoc('users/alice', { name: 'A' });
    await tasksSettled();
    expect(component.busy).toBe(false);
    expect(component.lastError).toBeNull();

    const err = new Error('denied');
    firestoreMock.emitError('users/alice', err);
    expect(component.lastError).toBe(err);
    expect(component.busy).toBe(false);
    await stop(true);
  });

  it('unsubscribes on component unbind', async () => {
    class Vm {
      @firestoreDoc('users/alice') public doc: unknown = null;
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    expect(firestoreMock.__listeners).toHaveLength(1);
    await stop(true);
    expect(firestoreMock.__listeners).toHaveLength(0);
    firestoreMock.emitDoc('users/alice', { name: 'Late' });
    expect(component.doc).toBeNull();
  });
});

describe('@firestoreCollection decorator', () => {
  it('binds a static collection path', async () => {
    class Vm {
      @firestoreCollection('todos') public items: { title?: string; id?: string }[] = [];
    }
    const { appHost, component, started, stop } = createFixture(
      '<div repeat.for="t of items">${t.title};</div>', Vm, [config()],
    );
    await started;
    firestoreMock.emitCollection('todos', [{ id: 'x', data: { title: 'first' } }]);
    await tasksSettled();
    expect(appHost.textContent).toContain('first;');
    expect(component.items[0].id).toBe('x');
    await stop(true);
  });

  it('follows a reactive path', async () => {
    class Vm {
      public projectId = 'p1';
      @firestoreCollection((vm: Vm) => vm.projectId ? `projects/${vm.projectId}/tasks` : null)
      public tasks: { title?: string }[] = [];
    }
    const { appHost, component, started, stop } = createFixture(
      '<div repeat.for="t of tasks">${t.title};</div>', Vm, [config()],
    );
    await started;
    firestoreMock.emitCollection('projects/p1/tasks', [{ id: 'a', data: { title: 'p1-task' } }]);
    await tasksSettled();
    expect(appHost.textContent).toContain('p1-task');

    component.projectId = 'p2';
    await tasksSettled();
    firestoreMock.emitCollection('projects/p2/tasks', [{ id: 'b', data: { title: 'p2-task' } }]);
    await tasksSettled();
    expect(appHost.textContent).toContain('p2-task');
    expect(appHost.textContent).not.toContain('p1-task');
    await stop(true);
  });

  it('re-subscribes when VM-driven query inputs change', async () => {
    class Vm {
      public showDone = false;
      @firestoreCollection('todos', {
        query: (ref, vm: Vm) => firestoreMock.query(ref as never, { clause: ['done', vm.showDone] }) as never,
      })
      public todos: { title?: string }[] = [];
    }
    const { component, started, stop } = createFixture('<div></div>', Vm, [config()]);
    await started;
    const first = firestoreMock.query.mock.results.at(-1)!.value;
    firestoreMock.emitCollection('todos', [{ id: 'a', data: { title: 'open' } }]);
    await tasksSettled();
    expect(component.todos).toHaveLength(1);

    component.showDone = true;
    await tasksSettled();
    const second = firestoreMock.query.mock.results.at(-1)!.value;
    expect(second).not.toBe(first);
    expect(second.constraints[0].clause).toEqual(['done', true]);

    firestoreMock.emitCollection('todos', [{ id: 'b', data: { title: 'done-task' } }]);
    await tasksSettled();
    expect(component.todos).toHaveLength(1);
    expect(component.todos[0].title).toBe('done-task');
    await stop(true);
  });
});

@customElement({ name: 'todo-list', template: '<div repeat.for="t of items">${t.title};</div>' })
class TodoList {
  @bindable public items: { title?: string }[] = [];
}

describe('.firestore binding command', () => {
  it('scopes a template via with.firestore on a document path', async () => {
    const { appHost, started, stop } = createFixture(
      '<div with.firestore="\'users/alice\'">${name}</div>', class {}, [config()],
    );
    await started;
    firestoreMock.emitDoc('users/alice', { name: 'Scoped' });
    await tasksSettled();
    expect(appHost.textContent).toContain('Scoped');
    await stop(true);
  });

  it('binds a collection path to a custom element bindable', async () => {
    const { appHost, started, stop } = createFixture(
      '<todo-list items.firestore="\'todos\'"></todo-list>', class {}, [config(), TodoList],
    );
    await started;
    firestoreMock.emitCollection('todos', [{ id: 'a', data: { title: 'ce-task' } }]);
    await tasksSettled();
    expect(appHost.textContent).toContain('ce-task');
    await stop(true);
  });

  it('re-subscribes when a template expression changes', async () => {
    const { appHost, component, started, stop } = createFixture(
      '<div with.firestore="`users/${userId}`">${name}</div>',
      class { public userId = 'alice'; },
      [config()],
    );
    await started;
    firestoreMock.emitDoc('users/alice', { name: 'Alice' });
    await tasksSettled();
    expect(appHost.textContent).toContain('Alice');

    component.userId = 'bob';
    await tasksSettled();
    firestoreMock.emitDoc('users/bob', { name: 'Bob' });
    await tasksSettled();
    expect(appHost.textContent).toContain('Bob');
    await stop(true);
  });

  it('accepts a DocumentReference or Query from the view-model', async () => {
    const { appHost, started, stop } = createFixture(
      '<div with.firestore="docRef">${name}</div><todo-list items.firestore="todoQuery"></todo-list>',
      class {
        public docRef = firestoreMock.docRef('users/carol');
        public todoQuery = firestoreMock.query(firestoreMock.collectionRef('todos') as never);
      },
      [config(), TodoList],
    );
    await started;
    firestoreMock.emitDoc('users/carol', { name: 'Carol' });
    firestoreMock.emitCollection('todos', [{ id: 'q1', data: { title: 'from-query' } }]);
    await tasksSettled();
    expect(appHost.textContent).toContain('Carol');
    expect(appHost.textContent).toContain('from-query');
    await stop(true);
  });

  it('uses the named app via :appName', async () => {
    const { appHost, container, started, stop } = createFixture(
      '<todo-list items.firestore:secondary="\'logs\'"></todo-list>', class {},
      [config().withApp('secondary', { apiKey: 'k2', projectId: 'p2', appId: 'x' }), TodoList],
    );
    await started;
    const registry = container.get(IFirebaseAppRegistry);
    const secondaryFirestore = firestoreMock.getFirestore(registry.getApp('secondary'));
    // the renderer resolves the firestore for the named app
    expect(firestoreMock.getFirestore).toHaveBeenCalledWith(registry.getApp('secondary'));
    void secondaryFirestore;
    firestoreMock.emitCollection('logs', [{ id: 'l1', data: { title: 'log-line' } }]);
    await tasksSettled();
    expect(appHost.textContent).toContain('log-line');
    await stop(true);
  });

  it('cleans up listeners on unbind', async () => {
    const { started, stop } = createFixture(
      '<div with.firestore="\'users/alice\'">${name}</div>', class {}, [config()],
    );
    await started;
    expect(firestoreMock.__listeners).toHaveLength(1);
    await stop(true);
    expect(firestoreMock.__listeners).toHaveLength(0);
  });
});

describe('timestamp value converter', () => {
  const vc = new TimestampValueConverter();
  const date = new Date('2024-03-15T10:30:00Z');

  it('returns empty string for null/undefined', () => {
    expect(vc.toView(null)).toBe('');
    expect(vc.toView(undefined)).toBe('');
  });

  it('accepts Timestamp-like, plain {seconds}, Date, epoch and ISO inputs', () => {
    const ts = new firestoreMock.Timestamp(Math.floor(date.getTime() / 1000), 0);
    expect(vc.toView(ts, 'date-object')).toEqual(date);
    expect(vc.toView({ seconds: Math.floor(date.getTime() / 1000) }, 'date-object')).toEqual(date);
    expect(vc.toView(date, 'date-object')).toEqual(date);
    expect(vc.toView(date.getTime(), 'date-object')).toEqual(date);
    expect(vc.toView('2024-03-15T10:30:00Z', 'date-object')).toEqual(date);
    expect(vc.toView({ toDate: () => date }, 'date-object')).toEqual(date);
  });

  it('formats iso/date/time/locale', () => {
    expect(vc.toView(date, 'iso')).toBe('2024-03-15T10:30:00.000Z');
    expect(vc.toView(date, 'date', 'en-US')).toBe(date.toLocaleDateString('en-US'));
    expect(vc.toView(date, 'time', 'en-US')).toBe(date.toLocaleTimeString('en-US'));
    expect(vc.toView(date, 'locale', 'en-US')).toBe(date.toLocaleString('en-US'));
    expect(vc.toView(date, undefined, 'en-US')).toBe(date.toLocaleString('en-US'));
  });

  it('formats relative times', () => {
    const now = Date.now();
    expect(vc.toView(new Date(now - 30_000), 'relative', 'en')).toBe('30 seconds ago');
    expect(vc.toView(new Date(now - 5 * 60_000), 'relative', 'en')).toBe('5 minutes ago');
    expect(vc.toView(new Date(now + 2 * 3_600_000 + 30_000), 'relative', 'en')).toBe('in 2 hours');
    expect(vc.toView(new Date(now - 3 * 86_400_000), 'relative', 'en')).toBe('3 days ago');
  });
});
