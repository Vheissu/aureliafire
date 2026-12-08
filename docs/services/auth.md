# Auth

`IAuthService` wraps `onIdTokenChanged` and exposes the current user, token and claims as reactive properties. The raw `Auth` instance is available as `IFirebaseAuth` or `authService.auth`.

## IAuthService

| Member | Type | Notes |
|---|---|---|
| `user` | `User \| null` | Current user. Aurelia-reactive — bind it directly. |
| `isAuthenticated` | `boolean` | `user != null`. |
| `isLoading` | `boolean` | `true` until the first auth state emission. |
| `idToken` | `string \| null` | Latest ID token from `getIdTokenResult`. |
| `claims` | `ParsedToken \| null` | Custom claims from the token result. |
| `ready` | `Promise<User \| null>` | Resolves on the first auth state emission. |
| `auth` | `Auth` | The raw SDK instance. |
| `forApp(name?)` | `IAuthService` | Service bound to a named app. |
| `signInWithEmail(email, password)` | `Promise<UserCredential>` | `signInWithEmailAndPassword`. |
| `signUpWithEmail(email, password)` | `Promise<UserCredential>` | `createUserWithEmailAndPassword`. |
| `signInWithGoogle(scopes?)` | `Promise<UserCredential>` | Popup with a `GoogleAuthProvider`. |
| `signInWithPopup(provider)` | `Promise<UserCredential>` | Any `AuthProvider`. |
| `signInWithRedirect(provider)` | `Promise<never>` | Redirects — doesn't resolve a credential. |
| `signInAnonymously()` | `Promise<UserCredential>` | Anonymous sign-in. |
| `signOut()` | `Promise<void>` | Signs out. |
| `sendPasswordReset(email)` | `Promise<void>` | `sendPasswordResetEmail`. |
| `getIdToken(forceRefresh?)` | `Promise<string \| null>` | Refreshes the token. |
| `getClaims(forceRefresh?)` | `Promise<ParsedToken \| null>` | Refreshes and returns claims. |
| `subscribe(cb)` | `IDisposable` | Emits `IAuthState` immediately, then on every change. |
| `dispose()` | `void` | Unsubscribes the `onIdTokenChanged` listener. |

`subscribe` fires synchronously with the current state, then on every change — it's a BehaviorSubject-shaped contract, no RxJS involved.

```ts
const auth = resolve(IAuthService);
await auth.ready; // first emission happened
const sub = auth.subscribe(({ user, claims }) => { /* ... */ });
// later: sub.dispose()
```

## @authUser

Binds a component field to the user — or to whatever a selector returns:

```ts
import { authUser } from '@vheissu/aureliafire/auth';
import type { User } from 'firebase/auth';

export class Header {
  @authUser()
  public user: User | null = null;

  @authUser((user, state) => user?.displayName ?? 'Guest')
  public displayName = '';

  @authUser({ app: 'admin' })
  public admin: User | null = null;
}
```

The selector receives `(user, state)` — the full `IAuthState` — so `state.claims.role` works too. The subscription is created in `bind()` and disposed in `unbind()`.

## .auth binding command

`target.auth="expression"` evaluates the expression against an auth scope — `user`, `isAuthenticated`, `isLoading`, `idToken`, `claims` are top-level names — and updates the target on every auth change:

```html
<span textcontent.auth="user.displayName"></span>
<div if.auth="isAuthenticated">Signed in</div>
<div if.auth="isLoading">Checking session…</div>
<img src.auth="user.photoURL ?? '/avatar.png'">
```

Shorthand: `user.auth` (empty expression) is the same as `textcontent.auth="user"` on a `<span>`.

`$parent` reaches the component's own properties:

```html
<span textcontent.auth="`${user.email} — ${$parent.title}`"></span>
```

Named app with the `:appName` suffix:

```html
<span textcontent.auth:admin="user.email"></span>
```

## `& auth` binding behavior

`& auth` re-evaluates any ordinary binding when auth state changes — interpolations, `let`, `if.bind`, `PropertyBinding`s:

```html
<span>${user.displayName & auth}</span>
<let u.bind="user & auth"></let> ${u.email}
<div if.bind="isAuthenticated & auth">Members only</div>
```

Pass the app name as the behavior's argument:

```html
<span>${user.email & auth:'admin'}</span>
```

Use `.auth` when the whole binding is about auth state; use `& auth` when an ordinary binding should *also* refresh on auth changes.

## Token refresh races

`idToken`/`claims` update through `getIdTokenResult()`. If a token refresh is in flight while the user signs out (or the service is disposed), the stale result is dropped — the properties never flip back to a signed-in value after sign-out.
