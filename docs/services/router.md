# Router

`@vheissu/aureliafire/router` adds auth guards and page-view tracking for `@aurelia/router` — an **optional** peer dependency, so this subpath is never imported by the main barrel. Install and register the router separately:

```ts
import Aurelia from 'aurelia';
import { RouterConfiguration } from '@aurelia/router';
import { FirebaseConfiguration } from '@vheissu/aureliafire';

Aurelia
  .register(RouterConfiguration)
  .register(FirebaseConfiguration.configure(firebaseOptions))
  .app(App)
  .start();
```

## authGuard

`authGuard(pipe, options)` returns an `IRegistry` that registers a `canLoad` lifecycle hook. Drop it in a route component's `dependencies`:

```ts
import { authGuard, redirectUnauthorizedTo } from '@vheissu/aureliafire/router';

export class Dashboard {
  public static dependencies = [authGuard(redirectUnauthorizedTo('/login'))];
}
```

Or via `@route` metadata: `@route({ dependencies: [authGuard(...)] })`.

The hook resolves `IAuthService`, awaits `authService.ready` (navigation waits for the first auth emission instead of flashing a redirect), then runs the pipes in order. The first non-`true` result wins: `false` cancels the navigation, a string redirects to that path. With no pipes, the default is `user !== null`.

Each `register(container)` call creates a fresh hook bound to that container — the same decorated class or guard registry is safe across SSR requests and multiple app instances.

## Pipes

An `AuthPipe` is `(user, context) => AuthPipeResult | Promise<AuthPipeResult>` where `AuthPipeResult = boolean | string`. `context` is `{ authService, params, next, current }`.

Built-in factories:

| Factory | Behavior |
|---|---|
| `redirectUnauthorizedTo(path)` | `true` when signed in, else `path`. |
| `redirectLoggedInTo(path)` | `true` when signed out, else `path`. |
| `emailVerified(pathOrFalse = false)` | `true` when `user.emailVerified`, else `pathOrFalse`. |
| `hasCustomClaim(claim, pathOrFalse = false)` | `true` when `claims[claim]` is truthy, else `pathOrFalse`. |
| `customClaims(predicate, pathOrFalse = false)` | Runs your `(claims, user)` predicate; `pathOrFalse` on failure. |

```ts
authGuard([redirectUnauthorizedTo('/login'), hasCustomClaim('admin', '/forbidden')])
```

Custom pipe:

```ts
const paidTier: AuthPipe = async (user, { authService }) => {
  const claims = await authService.getClaims();
  return claims?.tier === 'paid' ? true : '/upgrade';
};
```

## Class decorators

For routed components there are TC39 class decorators that attach the guard via component metadata:

```ts
import { requireAuth, requireGuest, requireClaim, firebaseAuthGuard } from '@vheissu/aureliafire/router';

@requireAuth('/login')
export class Dashboard {}

@requireGuest('/dashboard')
export class LoginPage {}

@requireClaim('admin', '/forbidden')
export class AdminPage {}

@firebaseAuthGuard([redirectUnauthorizedTo('/login'), paidTier])
export class Billing {}
```

`@requireAuth` without a redirect just requires a user. All four accept `{ app: 'name' }` as the last argument for named apps.

## FirebaseRouterAnalytics

Registers an `AppTask.activated` task that subscribes to `au:router:navigation-end` and calls `analytics.trackPageView` with the resolved path:

```ts
import { FirebaseRouterAnalytics } from '@vheissu/aureliafire/router';

Aurelia.register(FirebaseRouterAnalytics);
```

`.configure` customizes the mapping or skips events:

```ts
Aurelia.register(FirebaseRouterAnalytics.configure({
  mapEvent: (event) => {
    const path = event.finalInstructions.toPath();
    return path.startsWith('/internal') ? null : { pagePath: path, pageTitle: document.title };
  },
}));
```

Return `null` from `mapEvent` to skip a navigation. The subscription is registered with `IFirebaseAppRegistry.trackDisposable`, so it tears down on app deactivation. `FirebaseRouterAnalytics` no-ops when `IRouterEvents` isn't in the container.
