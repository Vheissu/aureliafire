# Configuration

There are three ways to register Aureliafire. All of them produce the same container registrations — pick whichever fits how your app is built.

## Explicit options

```ts
import { FirebaseConfiguration } from '@vheissu/aureliafire';

Aurelia.register(FirebaseConfiguration.configure({
  apiKey: '...',
  projectId: 'demo-app',
  appId: '...',
}));
```

`configure` accepts a `FirebaseOptions` object, an already-initialized `FirebaseApp`, or a full `IFirebaseAppConfig`:

```ts
import { initializeApp } from 'firebase/app';

const app = initializeApp({ apiKey: '...', projectId: 'demo-app' });
Aurelia.register(FirebaseConfiguration.configure(app));
```

```ts
Aurelia.register(FirebaseConfiguration.configure({
  config: { apiKey: '...', projectId: 'demo-app', appId: '...' },
  emulators: true,
  idField: 'docId',
}));
```

## Customize callback

```ts
Aurelia.register(FirebaseConfiguration.customize((config) => {
  config.config = { apiKey: '...', projectId: 'demo-app', appId: '...' };
  config.emulators = { firestore: ['localhost', 8085] };
}));
```

## Zero-config discovery

Registering `FirebaseConfiguration` itself (or `FirebaseDefaultConfiguration`, an alias) leaves `config` empty and discovers options in this order:

1. `globalThis.__FIREBASE_CONFIG__` — useful for frameworks that inject config at runtime
2. `import.meta.env` `VITE_FIREBASE_*` variables (Vite)
3. `process.env` `FIREBASE_*` / `VITE_FIREBASE_*` variables

Recognized variables: `API_KEY`, `AUTH_DOMAIN`, `DATABASE_URL`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`, `MEASUREMENT_ID` (each prefixed with `VITE_FIREBASE_` for bundlers, `FIREBASE_` for plain `process.env`). Discovery requires at least an `apiKey` or `projectId`; if nothing turns up but an app with the same name already exists via `getApps()`, it's reused. Otherwise registration throws a friendly error.

```ts
Aurelia.register(FirebaseConfiguration);
```

## Options

`IFirebaseAppConfig` — the full per-app config object:

| Option | Type | Purpose |
|---|---|---|
| `config` | `FirebaseOptions \| FirebaseApp \| (() => FirebaseApp)` | Options, an existing app, or a factory. Omit for discovery. |
| `name` | `string` | App name. Defaults to `[DEFAULT]`. |
| `emulators` | `boolean \| IFirebaseEmulatorConfig` | `true` connects every service to its default emulator port; an object overrides per service. |
| `auth` | `(app) => Auth` | Custom `Auth` factory, e.g. `initializeAuth` with a specific persistence. |
| `firestore` | `(app) => Firestore` | Custom `Firestore` factory, e.g. `initializeFirestore` with cache settings. |
| `database` | `(app) => Database` | Custom `Database` factory. |
| `storage` | `(app) => FirebaseStorage` | Custom storage factory. |
| `functions` | `(app) => Functions` | Custom `Functions` factory. |
| `functionsRegionOrCustomDomain` | `string` | Region or custom domain used when no `functions` factory is given. |
| `analytics` | `(app) => Analytics` | Custom `Analytics` factory. |
| `remoteConfig` | `(app) => RemoteConfig` | Custom `RemoteConfig` factory. |
| `remoteConfigDefaults` | `Record<string, string \| number \| boolean>` | Applied to Remote Config on first resolution. |
| `remoteConfigSettings` | `Partial<RemoteConfigSettings>` | `minimumFetchIntervalMillis`, `fetchTimeoutMillis`, etc. |
| `idField` | `string \| false` | Field injected with the document id on reads. Defaults to `'id'`; `false` disables. |

## Custom SDK factories

Use the factory options when the default `getX(app)` call isn't what you need:

```ts
import { initializeFirestore, persistentLocalCache } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getRemoteConfig } from 'firebase/remote-config';

Aurelia.register(FirebaseConfiguration.customize((config) => {
  config.config = firebaseOptions;
  config.firestore = (app) =>
    initializeFirestore(app, { localCache: persistentLocalCache() });
  config.functions = (app) => getFunctions(app, 'europe-west1');
  // or: config.functionsRegionOrCustomDomain = 'europe-west1';
  config.remoteConfig = (app) => {
    const rc = getRemoteConfig(app);
    return rc;
  };
  config.remoteConfigDefaults = { feature_flag: false };
  config.remoteConfigSettings = { minimumFetchIntervalMillis: 60_000 };
}));
```

Factories are called once per app, the first time the service is resolved, and the result is cached.

## Lazy resolution

Every SDK instance is registered with `Registration.cachedCallback` behind the app registry. Resolving `IFirestore` initializes the `Firestore` SDK and nothing else — Auth, Database, Storage, Functions, Analytics and Remote Config stay untouched until something resolves them. Combined with `sideEffects: false` and per-service subpath imports, unused Firebase modules never reach your bundle.

## Lifecycle

Two `AppTask`s do the work:

- `AppTask.creating` — initializes the default app and every app registered via `.withApp(name, config)`.
- `AppTask.deactivating` — calls `IFirebaseAppRegistry.dispose()`, which runs every tracked disposable: live objects (`liveDoc`, `liveCollection`, `liveValue`, `liveList`), the auth service's `onIdTokenChanged` listener, and anything else registered through `registry.trackDisposable`. Service caches are cleared; a fresh container gets fresh services.
