# Getting Started

## Requirements

- Node >= 20.16
- An Aurelia 2 app (`2.0.0-rc.1` or later, or stable v2)
- `firebase` `^11`, `^12`, or `^13`
- Standard TC39 decorators — Aureliafire doesn't need `experimentalDecorators` or `emitDecoratorMetadata` in your `tsconfig`.

## Install

```bash
npm install @vheissu/aureliafire firebase
```

`@aurelia/router` is an optional peer — install it only if you plan to use the auth guards in `@vheissu/aureliafire/router`.

## Setup

Register the plugin once in `main.ts`:

```ts
import Aurelia from 'aurelia';
import { FirebaseConfiguration } from '@vheissu/aureliafire';
import { App } from './app';

Aurelia
  .register(FirebaseConfiguration.configure({
    apiKey: '...',
    authDomain: 'demo-app.firebaseapp.com',
    projectId: 'demo-app',
    storageBucket: 'demo-app.appspot.com',
    appId: '...',
  }))
  .app(App)
  .start();
```

`FirebaseConfiguration.configure` also accepts a full config object (`{ config, emulators, idField, ... }`) or a `FirebaseApp` you initialized yourself. Registering plain `FirebaseConfiguration` (no `.configure`) discovers options from `__FIREBASE_CONFIG__` or `VITE_FIREBASE_*` env vars — see [Configuration](./configuration).

## First component

A component that reads a Firestore document and the signed-in user:

```ts
// profile.ts
import { authUser, firestoreDoc } from '@vheissu/aureliafire';

interface Profile {
  displayName: string;
  title: string;
}

export class UserProfile {
  @authUser((user) => user?.email ?? 'signed out')
  public email = '';

  @firestoreDoc<Profile>((vm) => vm.userId ? `users/${vm.userId}` : null)
  public profile: Profile | null = null;

  public userId = 'abc123';
}
```

```html
<!-- profile.html -->
<h1>${email}</h1>
<div if.bind="profile">
  ${profile.displayName} · ${profile.title}
</div>
```

`@authUser` writes `User | null` (or whatever the selector returns) to the field and keeps it updated. `@firestoreDoc` subscribes to `onSnapshot` under the hood — the factory runs through Aurelia's observation system, so changing `userId` tears down the old listener and subscribes to the new path. Both stop listening when the component unbinds.

## Next steps

- [Configuration](./configuration) — all three setup styles, custom SDK factories, per-service options
- [Emulators](./emulators) — connect the Firebase Emulator Suite
- [Auth](../services/auth) — the auth service, decorators, and the `.auth` / `& auth` template syntax
- [Cloud Firestore](../services/firestore) — typed reads, live objects, decorators, `.firestore`
