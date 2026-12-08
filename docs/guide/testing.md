# Testing

Aureliafire components are plain Aurelia components. Test them with Vitest (or Jest) plus `@aurelia/testing`'s `createFixture`, and replace Firebase with either fake service registrations or module mocks.

## Mock the services

The simplest approach — register a stub over `IAuthService` / `IFirestoreService` before the real ones would resolve:

```ts
import { Registration } from '@aurelia/kernel';
import { createFixture } from '@aurelia/testing';
import { IAuthService } from '@vheissu/aureliafire/auth';
import { IFirestoreService } from '@vheissu/aureliafire/firestore';
import { FirebaseConfiguration } from '@vheissu/aureliafire';

const fakeAuth = {
  user: { uid: 'u1', displayName: 'Ada', emailVerified: true },
  isAuthenticated: true,
  isLoading: false,
  idToken: 'token',
  claims: { admin: true },
  ready: Promise.resolve({ uid: 'u1' }),
  forApp() { return this; },
  subscribe(cb) { cb({ user: this.user, isAuthenticated: true, isLoading: false, idToken: 'token', claims: {} }); return { dispose() {} }; },
  signOut: vi.fn(),
};

createFixture('<profile-page>', App, [
  FirebaseConfiguration.configure({ apiKey: 'k', projectId: 'p', appId: 'a' }),
  Registration.instance(IAuthService, fakeAuth),
]);
```

`Registration.instance` wins over the plugin's `Registration.singleton` as long as it's registered after `FirebaseConfiguration` — register it inside `createFixture`'s component container via the dependencies array, or on the component class itself.

## Mock `firebase/*` modules

For tests that exercise the real services against a fake SDK, mock the Firebase modules directly. Vite aliases `vi.mock` ahead of the bundle:

```ts
vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({ __type: 'firestore' })),
  connectFirestoreEmulator: vi.fn(),
  doc: vi.fn((fs, path) => ({ __type: 'document', path })),
  collection: vi.fn((fs, path) => ({ __type: 'collection', path })),
  onSnapshot: vi.fn((ref, next) => {
    next({ exists: () => true, id: 'x', data: () => ({ name: 'Ada' }), ref });
    return vi.fn();
  }),
}));
```

Model only the surface your code uses — `doc`/`collection`/`onSnapshot`/`getDoc` for reads, `setDoc`/`addDoc`/`updateDoc`/`deleteDoc` for writes. The plugin's own `test/mocks/` folder has full working examples for every service (`firestore.ts`, `auth.ts`, `database.ts`, `storage.ts`, `functions.ts`, `analytics.ts`, `remote-config.ts`) — copy them into your test suite and drive auth state with `emitUser`, snapshots with `emitDoc`/`emitCollection`.

## Run against the Emulator Suite

For end-to-end confidence, skip mocks entirely and point the plugin at the Emulator Suite:

```ts
FirebaseConfiguration.configure({
  config: { apiKey: 'fake', projectId: 'demo-test', appId: '1:2:web:3' },
  emulators: true,
});
```

The demo project id (`demo-*`) tells the SDK it never has to reach the real backend. Seed Firestore/Auth in `beforeEach` through the emulator's REST API or the Admin SDK, and your components run against real SDK semantics.

## Tips

- `await fixture.started` finishes component `bind()`; async SDK promises still need a real `setTimeout` tick before asserting — `tasksSettled()` alone doesn't flush mocked promise chains.
- `await fixture.stop(true)` runs `unbind`/`detaching`, which is where decorator and binding listeners tear down — assert `unsubscribe` was called there.
- The `ready` promise on `IAuthService` resolves on the **first** auth state emission. If your mock doesn't replay the current user to new subscribers, emit one before `canLoad`-style code runs.
