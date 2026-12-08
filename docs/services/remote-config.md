# Remote Config

`IRemoteConfigService` wraps `getRemoteConfig`/`fetchAndActivate` and notifies subscribers when activation changes values. It's SSR-safe: `getRemoteConfig()` returns `null` off-browser and the getters fall back gracefully.

## IRemoteConfigService

| Method | Returns | Notes |
|---|---|---|
| `getRemoteConfig(appName?)` | `RemoteConfig \| null` | Applies `remoteConfigDefaults`/`remoteConfigSettings` on first resolution. |
| `fetchAndActivate(appName?)` | `Promise<boolean>` | Fetches + activates; notifies `subscribe` callbacks when activation happens. |
| `getString(key, app?)` | `string` | |
| `getNumber(key, app?)` | `number` | |
| `getBoolean(key, app?)` | `boolean` | |
| `getJSON<T>(key, fallback?, app?)` | `T \| undefined` | `JSON.parse` of the string value; `fallback` on parse failure or missing key. |
| `getAll(app?)` | `Record<string, Value>` | `getAll` passthrough. |
| `subscribe(cb)` | `IDisposable` | Fires after `fetchAndActivate` activates new values. |

```ts
const rc = resolve(IRemoteConfigService);
const sub = rc.subscribe(() => render());
await rc.fetchAndActivate();
// later: sub.dispose()
```

## Defaults and settings

```ts
FirebaseConfiguration.customize((config) => {
  config.remoteConfigDefaults = { feature_flag: false, max_items: 10 };
  config.remoteConfigSettings = { minimumFetchIntervalMillis: 60_000 };
});
```

## @remoteConfigValue

```ts
import { remoteConfigValue } from '@vheissu/aureliafire/remote-config';

export class Feature {
  @remoteConfigValue('banner_text')
  public banner = '';

  @remoteConfigValue('max_items', { type: 'number' })
  public maxItems = 0;

  @remoteConfigValue('feature_flag', { type: 'boolean' })
  public flag = false;

  @remoteConfigValue('layout', { type: 'json', fallback: { cols: 1 } })
  public layout: object = {};
}
```

`type` is `'string' | 'number' | 'boolean' | 'json'` (default `'string'`); `fallback` is used when the value is empty/missing or the JSON doesn't parse; `app` selects a named app.

The decorator subscribes to the service in `bind()` — calling `fetchAndActivate()` updates every decorated property across all live components — and unsubscribes in `unbind()`.
