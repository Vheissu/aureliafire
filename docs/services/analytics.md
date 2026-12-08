# Analytics

`IAnalyticsService` wraps `logEvent`, `setUserId`, `setUserProperties`, and adds a `trackPageView` helper. It's SSR-safe: when `getAnalytics` throws or isn't in a browser, `getAnalytics()` returns `null` and every method no-ops.

## IAnalyticsService

| Method | Notes |
|---|---|
| `getAnalytics(appName?)` | `Analytics \| null` — `null` off-browser or when unsupported. |
| `logEvent(name, params?, app?)` | `logEvent`. |
| `setUserId(id, app?)` | `setUserId`. |
| `setUserProperties(props, app?)` | `setUserProperties`. |
| `trackPageView(path, title?, app?)` | Logs `page_view` with `page_path`, `page_title`, `page_location`. |

```ts
const analytics = resolve(IAnalyticsService);
analytics.logEvent('signup', { plan: 'pro' });
analytics.trackPageView('/checkout', 'Checkout');
```

## fb-track / firebase-analytics

The `firebase-analytics` custom attribute (alias `fb-track`) logs an event when a DOM event fires on the host element:

```html
<button fb-track="signup_click">Sign up</button>
```

Full form, with bound params and a different DOM event:

```html
<button firebase-analytics="value: purchase; params.bind: { plan: 'pro' }; event: mouseover">
  Buy
</button>
```

Bindables: `value` (primary — the event name), `params` (`Record<string, unknown>`), `event` (DOM event name, default `'click'`), `app` (named app).

The listener attaches in `attached()` and is removed in `detaching()`, so re-parenting or `if.bind` toggles don't leak listeners.

## Router integration

`FirebaseRouterAnalytics` in `@vheissu/aureliafire/router` calls `trackPageView` on every `au:router:navigation-end` — see [Router](./router).
