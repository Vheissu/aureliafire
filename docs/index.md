---
layout: home

hero:
  name: Aureliafire
  text: Firebase for Aurelia 2
  tagline: Lazy DI services, TC39 decorators, template binding commands, and router guards built on Aurelia's own observation system.
  image: /logo.svg
  actions:
    - theme: brand
      text: Get Started
      link: /guide/getting-started
    - theme: alt
      text: API Reference
      link: /reference/api

features:
  - title: DI & lazy services
    details: Resolve raw SDK instances (IFirestore, IFirebaseAuth) or reactive services (IFirestoreService, IAuthService). Nothing initializes until something asks for it.
  - title: TC39 decorators
    details: '@firestoreDoc, @firestoreCollection, @authUser, @rtdbValue, @storageUrl, @callable, @remoteConfigValue — standard decorators, no experimentalDecorators flag.'
  - title: Template binding commands
    details: '.auth, .firestore, .rtdb, .rtdb-list, .storage binding commands plus the & auth binding behavior, compiled by Aurelia''s own template compiler.'
  - title: Reactive dynamic queries
    details: Path and query factories read through Aurelia's observation system, so vm.userId or vm.filter changes re-subscribe listeners automatically.
  - title: Emulators & named apps
    details: '.withEmulators(true) connects every service once, and .withApp(''admin'', ...) registers extra apps reachable from every decorator and command.'
  - title: Router guards & analytics
    details: authGuard pipes, @requireAuth/@requireGuest/@requireClaim class decorators, and FirebaseRouterAnalytics page-view tracking on navigation-end.
---

## Quick look

Register once in `main.ts`:

```ts
import Aurelia from 'aurelia';
import { FirebaseConfiguration } from '@vheissu/aureliafire';
import { App } from './app';

Aurelia
  .register(FirebaseConfiguration.configure({
    apiKey: '...',
    projectId: 'demo-app',
    appId: '...',
  }))
  .app(App)
  .start();
```

Then use it in a component — no observables, no `onSnapshot` plumbing, no cleanup code:

```ts
import { authUser, firestoreCollection, storageUrl } from '@vheissu/aureliafire';

export class TaskList {
  @authUser((user) => user?.displayName ?? 'Guest')
  public name = '';

  @firestoreCollection((vm) => `users/${vm.userId}/tasks`)
  public tasks: Task[] = [];

  @storageUrl((vm) => `avatars/${vm.userId}.png`)
  public avatarUrl = '';

  public userId = 'abc123';
}
```

```html
<h1>Tasks for ${name}</h1>
<img src.bind="avatarUrl">
<ul>
  <li repeat.for="task of tasks">${task.title} — ${task.created | timestamp:'relative'}</li>
</ul>
<p if.bind="isAuthenticated & auth">Signed in</p>
```
