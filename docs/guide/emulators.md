# Emulators

`.withEmulators()` (or `emulators` inside the app config) connects each Firebase service to a running emulator the first time that service is resolved. Analytics and Remote Config have no emulator and are skipped.

## Defaults

```ts
Aurelia.register(
  FirebaseConfiguration.configure({ config: firebaseOptions })
    .withEmulators(true)
);
```

`emulators: true` maps to the Emulator Suite's default ports:

| Service | Host | Port |
|---|---|---|
| Auth | `127.0.0.1` | `9099` |
| Firestore | `127.0.0.1` | `8080` |
| Realtime Database | `127.0.0.1` | `9000` |
| Cloud Storage | `127.0.0.1` | `9199` |
| Cloud Functions | `127.0.0.1` | `5001` |

## Custom host and port

Each service accepts three shapes:

```ts
FirebaseConfiguration.customize((config) => {
  config.config = firebaseOptions;
  config.emulators = {
    // auth: full URL string, optional warning suppression
    auth: 'http://localhost:9198',
    // or an object when you need disableWarnings
    // auth: { host: 'localhost', port: 9198, disableWarnings: true },

    // everything else: [host, port] tuple or { host, port }
    firestore: ['0.0.0.0', 8085],
    database: { host: '127.0.0.1', port: 9000 },
    storage: ['127.0.0.1', 9199],
    functions: { host: '127.0.0.1', port: 5001 },
  };
});
```

## Dev-only emulators

The common pattern — emulators in development, production elsewhere:

```ts
Aurelia.register(
  FirebaseConfiguration.customize((config) => {
    config.config = firebaseOptions;
    if (import.meta.env.DEV) {
      config.emulators = true;
    }
  })
);
```

## Per-app emulators

Emulator config lives on `IFirebaseAppConfig`, so named apps can point at different emulators (or none):

```ts
FirebaseConfiguration.configure({ config: firebaseOptions, emulators: true })
  .withApp('admin', { config: adminOptions, emulators: { firestore: ['127.0.0.1', 8085] } })
```

## Connect-once guarantee

Each service instance is tracked in a `WeakSet` (`registry.markEmulatorConnected`), so even if a service is resolved through several paths — `IFirestore`, `IFirestoreService.getFirestore()`, a decorator — `connectFirestoreEmulator` runs exactly once per instance. A disposed registry resets cleanly for the next app instance.
