# Named Apps

Most apps need one Firebase app. When you need two — say a public app and an admin app — register them with `.withApp(name, config)`:

```ts
Aurelia.register(
  FirebaseConfiguration.configure({ config: publicOptions })
    .withApp('admin', {
      config: adminOptions,
      emulators: true,
      idField: 'key',
    })
);
```

`withApp` accepts `FirebaseOptions` or a full `IFirebaseAppConfig`. Call it before registration — `.withApp()` and `.withEmulators()` throw once the configuration has been registered. The names `default` and `[DEFAULT]` are reserved for the default app.

## Services

Every service and raw-SDK resolver takes an app name:

```ts
const firestore = resolve(IFirestoreService).getFirestore('admin');
const db = resolve(IDatabaseService).getDatabase('admin');
const users = await resolve(IFirestoreService).getCollection('users', { app: 'admin' });
const auth = resolve(IAuthService).forApp('admin');
```

`forApp('admin')` returns a service bound to that app; `forApp()` (or `'default'` / `[DEFAULT]`) returns `this`. The same name argument appears throughout the service APIs — `getValue(path, 'admin')`, `getDownloadURL(path, 'admin')`, `callable(name, { app: 'admin' })`, and so on.

## Decorators

Every decorator takes `{ app }` in its options:

```ts
export class AdminPage {
  @authUser({ app: 'admin' })
  public adminUser: User | null = null;

  @firestoreCollection<AuditEntry>('audit_log', { app: 'admin' })
  public log: AuditEntry[] = [];

  @remoteConfigValue('admin_banner', { app: 'admin' })
  public banner = '';
}
```

## Binding commands

Commands use the `:appName` suffix:

```html
<span textcontent.firestore:admin="'settings/main'"></span>
<status-panel value.rtdb:admin="'status'"></status-panel>
<img src.storage:admin="'logo.png'">
<span textcontent.auth:admin="user.email"></span>
```

## `& auth` binding behavior

The behavior takes the app name as its argument:

```html
<span>${user.displayName & auth:'admin'}</span>
<let u.bind="user & auth:'admin'"></let>
<div if.bind="isAuthenticated & auth:'admin'">admin signed in</div>
```

## Router guards

Guards accept `{ app }` too:

```ts
import { requireClaim } from '@vheissu/aureliafire/router';

@requireClaim('admin', '/forbidden', { app: 'admin' })
export class AdminDashboard {}
```

```ts
authGuard(hasCustomClaim('super', '/nope'), { app: 'admin' })
```

## Checking registered apps

The registry exposes what was registered:

```ts
const registry = resolve(IFirebaseAppRegistry);
registry.getAppNames();  // ['[DEFAULT]', 'admin']
registry.hasApp('admin'); // true
registry.getApp('admin'); // FirebaseApp
```
