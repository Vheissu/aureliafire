# API Reference

Scannable index of the public surface. Signatures are simplified — the shipped `.d.ts` files are authoritative.

## DI interfaces

| Interface | Resolves to | Subpath |
|---|---|---|
| `IFirebaseApp` | `FirebaseApp` (default app) | `app` |
| `IFirebaseAppRegistry` | `FirebaseAppRegistry` | `app` |
| `IFirebaseAuth` | `Auth` | `auth` |
| `IFirestore` | `Firestore` | `firestore` |
| `IFirebaseDatabase` | `Database` | `database` |
| `IFirebaseStorage` | `FirebaseStorage` | `storage` |
| `IFirebaseFunctions` | `Functions` | `functions` |
| `IFirebaseAnalytics` | `Analytics` (`null` off-browser) | `analytics` |
| `IFirebaseRemoteConfig` | `RemoteConfig` (`null` off-browser) | `remote-config` |
| `IAuthService` | `AuthService` | `auth` |
| `IFirestoreService` | `FirestoreService` | `firestore` |
| `IDatabaseService` | `DatabaseService` | `database` |
| `IStorageService` | `StorageService` | `storage` |
| `IFunctionsService` | `FunctionsService` | `functions` |
| `IAnalyticsService` | `AnalyticsService` | `analytics` |
| `IRemoteConfigService` | `RemoteConfigService` | `remote-config` |

## Configuration

| Export | Signature |
|---|---|
| `FirebaseConfiguration` | `.configure(options \| app \| IFirebaseAppConfig)`, `.customize(cb)`, `.register(container)` |
| `FirebaseDefaultConfiguration` | Zero-config alias for `FirebaseConfiguration` |
| `createFirebaseConfiguration` | `(config?: IFirebaseAppConfig) => IFirebaseConfiguration` |
| `IFirebaseConfiguration` | `withApp(name, config)`, `withEmulators(emulators?)` |
| `IFirebaseAppConfig` | `config`, `name`, `emulators`, SDK factories, `functionsRegionOrCustomDomain`, `remoteConfigDefaults/Settings`, `idField` |
| `IFirebaseEmulatorConfig` | Per-service `string` / `[host, port]` / `{ host, port, disableWarnings? }` |
| `DEFAULT_APP_NAME` | `'[DEFAULT]'` |
| `DEFAULT_EMULATORS` | `auth 9099`, `firestore 8080`, `database 9000`, `storage 9199`, `functions 5001` on `127.0.0.1` |

## Services

See each service page: [Auth](../services/auth), [Firestore](../services/firestore), [Realtime Database](../services/database), [Storage](../services/storage), [Functions](../services/functions), [Analytics](../services/analytics), [Remote Config](../services/remote-config).

## Decorators

| Decorator | Binds to | Options |
|---|---|---|
| `@authUser(selector?, options?)` | `User \| null` or selector result | `app` |
| `@firestoreDoc(pathOrFactory, options?)` | Doc data | `idField`, `refField`, `converter`, `app`, `defaultValue`, `onError`, `loadingProperty`, `errorProperty` |
| `@firestoreCollection(pathOrFactory, options?)` | Doc array | same + `constraints`, `query` |
| `@rtdbValue(pathOrFactory, options?)` | RTDB value | `app`, `defaultValue`, `onError`, `loadingProperty`, `errorProperty` |
| `@rtdbList(pathOrFactory, options?)` | RTDB list | same + `keyField` |
| `@storageUrl(pathOrFactory, options?)` | Download URL | `app`, `fallback`, `onError`, `loadingProperty`, `errorProperty` |
| `@callable(name, options?)` | Callable invoker | `HttpsCallableOptions & { app }` |
| `@remoteConfigValue(key, options?)` | Config value | `type`, `fallback`, `app` |

## Binding commands & behaviors

| Syntax | Effect |
|---|---|
| `target.auth="expr"` | Evaluates `expr` against the auth scope (`user`, `isAuthenticated`, `isLoading`, `idToken`, `claims`), updates on every auth change. `:appName` suffix for named apps. |
| `expr & auth` | Binding behavior — re-evaluates the binding on auth change. `& auth:'name'` for named apps. |
| `target.firestore="expr"` | Path → doc (even segments) or collection (odd) subscription; `Query`/`DocumentReference` supported. `:appName` suffix. |
| `target.rtdb="expr"` | Path/ref/Query → RTDB value. `:appName` suffix. |
| `target.rtdb-list="expr"` | Path/ref/Query → RTDB list with `keyField` injection. `:appName` suffix. |
| `target.storage="expr"` | Path/ref → resolved download URL. `:appName` suffix. |

## Value converters & custom attributes

| Resource | Usage |
|---|---|
| `timestamp` | `value \| timestamp[:format[:locale]]` — formats: `locale` (default), `date`, `time`, `iso`, `relative`, `date-object`. Accepts `Timestamp`, `{ seconds, nanoseconds }`, `Date`, epoch ms, ISO string. |
| `firebase-analytics` / `fb-track` | Custom attribute; bindables `value` (event name), `params`, `event` (DOM event, default `click`), `app`. |

## Router exports

| Export | Kind |
|---|---|
| `authGuard(pipe \| pipes?, { app }?)` | `IRegistry` registering a `canLoad` hook |
| `redirectUnauthorizedTo(path)` | `AuthPipe` factory |
| `redirectLoggedInTo(path)` | `AuthPipe` factory |
| `emailVerified(pathOrFalse?)` | `AuthPipe` factory |
| `hasCustomClaim(claim, pathOrFalse?)` | `AuthPipe` factory |
| `customClaims(predicate, pathOrFalse?)` | `AuthPipe` factory |
| `@requireAuth(redirectTo?, { app }?)` | Class decorator |
| `@requireGuest(redirectTo?, { app }?)` | Class decorator |
| `@requireClaim(claim, redirectTo?, { app }?)` | Class decorator |
| `@firebaseAuthGuard(pipe \| pipes, { app }?)` | Class decorator |
| `FirebaseRouterAnalytics` | `IRegistry`; `.configure({ app, mapEvent })` |
| `AuthPipe`, `AuthPipeResult`, `IAuthGuardContext` | Types |

## Instruction type IDs

For tooling that introspects compiled instructions: `itAuthBinding = 210`, `itFirestoreBinding = 211`, `itRtdbBinding = 212`, `itRtdbListBinding = 213`, `itStorageBinding = 214` — all exported from `@vheissu/aureliafire/auth`.
