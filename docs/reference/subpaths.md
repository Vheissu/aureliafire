# Subpath Imports

Aureliafire ships ten entrypoints. The root barrel re-exports everything except `router`, so `@aurelia/router` stays optional.

| Import | Exports |
|---|---|
| `@vheissu/aureliafire` | Everything below except `router`. |
| `@vheissu/aureliafire/app` | `FirebaseConfiguration`, `FirebaseDefaultConfiguration`, `createFirebaseConfiguration`, `FirebaseAppRegistry`, `IFirebaseApp`, `IFirebaseAppRegistry`, core config types, and utilities (`DEFAULT_EMULATORS`, `resolveAutoFirebaseOptions`, `isDocumentPath`, `isCollectionPath`, …). |
| `@vheissu/aureliafire/auth` | `IAuthService`, `IFirebaseAuth`, `IAuthState`, `AuthService`, `resolveAuthForApp`, `authUser`, `.auth` resources (`AuthAttributePattern`, `AuthBindingCommand`, `AuthBinding`, `AuthBindingBehavior`, instruction/renderers). |
| `@vheissu/aureliafire/firestore` | `IFirestoreService`, `IFirestore`, read/collection options, `ILiveDoc`, `ILiveCollection`, `FirestoreService`, `mapDocSnapshot`, `resolveFirestoreForApp`, `firestoreDoc`, `firestoreCollection`, `.firestore` resources, `TimestampValueConverter`. |
| `@vheissu/aureliafire/database` | `IDatabaseService`, `IFirebaseDatabase`, `IRtdbListOptions`, `ILiveRtdbValue`, `ILiveRtdbList`, `DatabaseService`, `resolveDatabaseForApp`, `rtdbValue`, `rtdbList`, `.rtdb`/`.rtdb-list` resources. |
| `@vheissu/aureliafire/storage` | `IStorageService`, `IFirebaseStorage`, `IUploadTaskState`, `StorageService`, `resolveStorageForApp`, `storageUrl`, `.storage` resources. |
| `@vheissu/aureliafire/functions` | `IFunctionsService`, `IFirebaseFunctions`, `FunctionsService`, `resolveFunctionsForApp`, `callable`. |
| `@vheissu/aureliafire/analytics` | `IAnalyticsService`, `IFirebaseAnalytics`, `AnalyticsService`, `resolveAnalyticsForApp`, `FirebaseAnalyticsCustomAttribute`. |
| `@vheissu/aureliafire/remote-config` | `IRemoteConfigService`, `IFirebaseRemoteConfig`, `RemoteConfigService`, `resolveRemoteConfigForApp`, `remoteConfigValue`. |
| `@vheissu/aureliafire/router` | `authGuard`, `requireAuth`, `requireGuest`, `requireClaim`, `firebaseAuthGuard`, the five pipe factories, `AuthPipe`/`IAuthGuardContext` types, `FirebaseRouterAnalytics`. Requires `@aurelia/router`. |

## Tree-shaking

The package is `sideEffects: false` and every SDK instance resolves through `Registration.cachedCallback` — lazily, per app, per service. Two consequences:

- Importing `@vheissu/aureliafire/firestore` never pulls `firebase/auth` or `firebase/storage` into your bundle.
- Registering `FirebaseConfiguration` doesn't initialize any service; each Firebase module initializes the first time its interface is resolved.

Split imports still work when you want them — `import { authUser } from '@vheissu/aureliafire/auth'` and `import { authGuard } from '@vheissu/aureliafire/router'` — or just use the root barrel and let the bundler tree-shake.
