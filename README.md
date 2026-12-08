# Aureliafire

**[Documentation](https://vheissu.github.io/aureliafire/)**

Firebase integration for Aurelia 2. Built around Aurelia's own DI container, TC39 decorators, custom binding commands, and lifecycle hooks instead of Zone.js or RxJS.

Register the plugin once and resolve raw Firebase SDK instances or Aureliafire's reactive services on demand. Services stay lazy until something asks for them, and listeners tear down automatically when a component unbinds.

## Install

```bash
npm install @vheissu/aureliafire firebase
```

Peer dependencies: `firebase` (`^11`, `^12`, or `^13`) and the Aurelia 2 core packages (`@aurelia/kernel`, `@aurelia/runtime`, `@aurelia/runtime-html`, `@aurelia/template-compiler`, `@aurelia/expression-parser`). `@aurelia/router` is optional and only needed if you import from `@vheissu/aureliafire/router`.

## Setup

Pass your Firebase config to `FirebaseConfiguration.configure`:

```ts
import Aurelia from 'aurelia';
import { FirebaseConfiguration } from '@vheissu/aureliafire';
import { MyApp } from './my-app';

Aurelia
  .register(
    FirebaseConfiguration.configure({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    }),
  )
  .app(MyApp)
  .start();
```

### Zero-config

If you register `FirebaseConfiguration` directly with no arguments, it looks for config in this order:

1. An already initialized default Firebase app (`getApps()`)
2. `globalThis.__FIREBASE_CONFIG__`
3. `VITE_FIREBASE_*` (or `FIREBASE_*`) environment variables (`API_KEY`, `AUTH_DOMAIN`, `DATABASE_URL`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`, `MEASUREMENT_ID`)

```ts
Aurelia.register(FirebaseConfiguration).app(MyApp).start();
```

### Custom factories and options

Pass a full config object to `configure` (or use `customize`) when you want custom SDK factories, emulator settings, or a different Firestore `idField` default:

```ts
import { initializeFirestore, persistentLocalCache } from 'firebase/firestore';
import { FirebaseConfiguration } from '@vheissu/aureliafire';

FirebaseConfiguration.configure({
  config: {
    apiKey: '...',
    projectId: 'my-app',
  },
  idField: 'id', // default; set to false to omit
  firestore: (app) => initializeFirestore(app, { localCache: persistentLocalCache() }),
  functionsRegionOrCustomDomain: 'australia-southeast1',
  remoteConfigDefaults: { banner_enabled: false },
});
```

## Emulators

Call `.withEmulators()` to connect Auth, Firestore, Realtime Database, Storage, and Functions to the default Firebase Emulator Suite ports on `127.0.0.1` (`9099`, `8080`, `9000`, `9199`, `5001`), or pass custom hosts and ports:

```ts
FirebaseConfiguration
  .configure(firebaseOptions)
  .withEmulators(import.meta.env.DEV);

// Or configure specific services
FirebaseConfiguration
  .configure(firebaseOptions)
  .withEmulators({
    auth: 'http://127.0.0.1:9099',
    firestore: ['127.0.0.1', 8080],
    functions: { host: '127.0.0.1', port: 5001 },
  });
```

Each SDK instance is tracked so hot reloads and test restarts never double-connect an emulator.

## Named apps

Chain `.withApp(name, config)` for multi-project setups:

```ts
FirebaseConfiguration
  .configure(primaryOptions)
  .withApp('analytics', secondaryOptions)
  .withApp('admin', { config: adminOptions, emulators: true });
```

Decorators take `{ app: 'admin' }`, services accept an `appName` argument (or `auth.forApp('admin')`), and binding commands use `:appName`:

```html
<span textcontent.auth:admin="user.email"></span>
<todo-list items.firestore:secondary="'logs'"></todo-list>
<img src.storage:media="'banners/hero.jpg'" alt="Hero">
```

## Auth

Inject `IAuthService` for reactive state (`user`, `isAuthenticated`, `isLoading`, `idToken`, `claims`, `ready`) and sign-in helpers, or inject `IFirebaseAuth` for the raw Firebase `Auth` instance.

```ts
import { resolve } from '@aurelia/kernel';
import { IAuthService, authUser } from '@vheissu/aureliafire';
import type { User } from 'firebase/auth';

export class NavBar {
  private readonly auth = resolve(IAuthService);

  @authUser()
  user: User | null = null;

  @authUser((user) => user?.displayName ?? 'Guest')
  displayName = 'Guest';

  signIn() {
    return this.auth.signInWithGoogle();
  }

  signOut() {
    return this.auth.signOut();
  }
}
```

In templates, use the `.auth` binding command or the `& auth` binding behavior (which works inside interpolations, `<let>`, and `.bind` expressions):

```html
<div if.auth="isAuthenticated">
  <span>Signed in as ${user.displayName & auth}</span>
  <button click.trigger="signOut()">Sign out</button>
</div>
<div if.auth="!isLoading && !isAuthenticated">
  <button click.trigger="signIn()">Sign in with Google</button>
</div>
```

## Firestore

### Decorators

`@firestoreDoc` and `@firestoreCollection` accept a static path, a Firebase reference/query, or a factory function. Any reactive view-model property read inside a factory (or inside `options.query`) is tracked through Aurelia's `IObservation`: changing `userId` or `showDone` tears down the old `onSnapshot` listener and subscribes to the new one.

```ts
import { bindable } from 'aurelia';
import { query, where, orderBy } from 'firebase/firestore';
import { firestoreDoc, firestoreCollection } from '@vheissu/aureliafire';

interface UserProfile {
  id: string;
  name: string;
}

interface Todo {
  id: string;
  title: string;
  done: boolean;
}

export class UserTodos {
  @bindable userId = '';
  showDone = false;
  isBusy = false;

  @firestoreDoc<UserProfile, UserTodos>((vm) => vm.userId ? `users/${vm.userId}` : null, {
    loadingProperty: 'isBusy',
  })
  profile: UserProfile | null = null;

  @firestoreCollection<Todo, UserTodos>('todos', {
    query: (ref, vm) => query(ref, where('done', '==', vm.showDone), orderBy('title')),
  })
  todos: Todo[] = [];
}
```

Both decorators also accept `converter`, `idField`, `refField`, `defaultValue`, `errorProperty`, `onError`, and `app`.

### Template binding

The `.firestore` binding command detects documents vs. collections by segment count (even = document, odd = collection) or by reference `.type`:

```html
<div with.firestore="`users/${userId}`">
  <h1>${name}</h1>
</div>

<todo-list items.firestore="'todos'"></todo-list>
```

### Service

Inject `IFirestoreService` (or raw `IFirestore`) for reads, writes, and imperative live subscriptions:

```ts
import { resolve } from '@aurelia/kernel';
import { IFirestoreService } from '@vheissu/aureliafire';

export class TodoActions {
  private readonly firestore = resolve(IFirestoreService);

  addTodo(title: string) {
    return this.firestore.addDoc('todos', { title, done: false });
  }

  toggle(id: string, done: boolean) {
    return this.firestore.updateDoc(`todos/${id}`, { done });
  }
}
```

### Timestamp value converter

Format Firestore `Timestamp` values (or `{ seconds, nanoseconds }`, `Date`, epoch ms, ISO strings) directly in templates:

```html
<span>${post.createdAt | timestamp}</span>
<span>${post.createdAt | timestamp:'date'}</span>
<span>${post.createdAt | timestamp:'relative'}</span>
<span>${post.createdAt | timestamp:'iso'}</span>
```

## Realtime Database

Use `@rtdbValue`, `@rtdbList`, `IDatabaseService` (or raw `IFirebaseDatabase`), and the `.rtdb` / `.rtdb-list` binding commands:

```ts
import { bindable } from 'aurelia';
import { rtdbValue, rtdbList } from '@vheissu/aureliafire';

export class ChatRoom {
  @bindable roomId = 'general';

  @rtdbValue<string, ChatRoom>((vm) => `rooms/${vm.roomId}/topic`)
  topic: string | null = null;

  @rtdbList<{ key: string; text: string }, ChatRoom>((vm) => `rooms/${vm.roomId}/messages`)
  messages: { key: string; text: string }[] = [];
}
```

```html
<span textcontent.rtdb="'stats/onlineCount'"></span>
<message-feed items.rtdb-list="`rooms/${roomId}/messages`"></message-feed>
```

## Storage

Resolve download URLs with `@storageUrl` or `.storage`, and track uploads reactively with `IStorageService.upload()`:

```ts
import { resolve } from '@aurelia/kernel';
import { IStorageService, storageUrl, type IUploadTaskState } from '@vheissu/aureliafire';

export class AvatarUploader {
  private readonly storage = resolve(IStorageService);

  avatarPath = 'avatars/alice.png';
  upload: IUploadTaskState | null = null;

  @storageUrl<AvatarUploader>((vm) => vm.avatarPath, { fallback: '/default-avatar.png' })
  avatarUrl: string | null = null;

  onFileSelected(file: File) {
    this.upload = this.storage.upload(`avatars/${file.name}`, file);
  }
}
```

```html
<img src.storage="`avatars/${userId}.png`" alt="User avatar">
<progress if.bind="upload" value.bind="upload.progress" max="100"></progress>
```

## Functions

Call Cloud Functions via `IFunctionsService` or bind a callable directly to a field with `@callable`:

```ts
import { callable } from '@vheissu/aureliafire';

export class InviteForm {
  @callable<{ email: string }, { ok: boolean }>('sendInvite')
  sendInvite!: (data: { email: string }) => Promise<{ ok: boolean }>;

  submit(email: string) {
    return this.sendInvite({ email });
  }
}
```

## Analytics

`IAnalyticsService` is SSR-safe and no-ops when Analytics isn't available in the current runtime. For declarative click tracking in templates, use the `fb-track` (or `firebase-analytics`) custom attribute:

```html
<button fb-track="upgrade_click">Upgrade</button>
<button firebase-analytics="value: purchase; params.bind: { plan: 'pro' }; event: click">Buy</button>
```

## Remote Config

Read parameters through `IRemoteConfigService` or `@remoteConfigValue`. Calling `remoteConfig.fetchAndActivate()` updates active `@remoteConfigValue` fields automatically:

```ts
import { remoteConfigValue } from '@vheissu/aureliafire';

export class PricingBanner {
  @remoteConfigValue('promo_enabled', { type: 'boolean' })
  showPromo = false;

  @remoteConfigValue('promo_copy')
  promoCopy = '';
}
```

## Router

Import from `@vheissu/aureliafire/router` for `@aurelia/router` route guards and page-view tracking.

### Auth guards

Use class decorators (`@requireAuth`, `@requireGuest`, `@requireClaim`, `@firebaseAuthGuard`) or pass `authGuard(...)` into route `dependencies`:

```ts
import { requireAuth, requireGuest, requireClaim, authGuard, redirectUnauthorizedTo, emailVerified } from '@vheissu/aureliafire/router';

@requireAuth('/login')
export class Dashboard {}

@requireGuest('/dashboard')
export class LoginPage {}

@requireClaim('admin', '/forbidden')
export class AdminPanel {}

// Custom pipe chain
export class BillingPage {
  static dependencies = [
    authGuard([redirectUnauthorizedTo('/login'), emailVerified('/verify-email')]),
  ];
}
```

Guards await `authService.ready` before deciding, so initial page loads wait for Firebase Auth to restore the session instead of bouncing signed-in users to `/login`.

### Page view tracking

Register `FirebaseRouterAnalytics` alongside `RouterConfiguration` to send `page_view` events on every `au:router:navigation-end`:

```ts
import { RouterConfiguration } from '@aurelia/router';
import { FirebaseConfiguration } from '@vheissu/aureliafire';
import { FirebaseRouterAnalytics } from '@vheissu/aureliafire/router';

Aurelia
  .register(
    RouterConfiguration,
    FirebaseConfiguration.configure(firebaseOptions),
    FirebaseRouterAnalytics,
  )
  .app(MyApp)
  .start();
```

## Subpath imports

Everything except the router module is re-exported from `@vheissu/aureliafire`. If you want tighter module boundaries, import from individual subpaths:

- `@vheissu/aureliafire/app`
- `@vheissu/aureliafire/auth`
- `@vheissu/aureliafire/firestore`
- `@vheissu/aureliafire/database`
- `@vheissu/aureliafire/storage`
- `@vheissu/aureliafire/functions`
- `@vheissu/aureliafire/analytics`
- `@vheissu/aureliafire/remote-config`
- `@vheissu/aureliafire/router`

## License

MIT
