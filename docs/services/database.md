# Realtime Database

`IDatabaseService` covers RTDB reads, writes, and live objects. The raw `Database` instance is `IFirebaseDatabase` or `databaseService.getDatabase()`.

## IDatabaseService

| Method | Returns | Notes |
|---|---|---|
| `getDatabase(appName?)` | `Database` | Raw SDK instance. |
| `ref(path?, appName?)` | `DatabaseReference` | `ref(db, path)`. |
| `getValue<T>(pathOrRef, app?)` | `Promise<T \| null>` | One-shot `get`/`val()`. |
| `set(pathOrRef, value, app?)` | `Promise<void>` | `set`. |
| `update(pathOrRef, values, app?)` | `Promise<void>` | `update` with a partial record. |
| `push(pathOrRef, value?, app?)` | `ThenableReference` | `push` — await it or read `.key`. |
| `remove(pathOrRef, app?)` | `Promise<void>` | `remove`. |
| `liveValue<T>(pathOrRef, options?)` | `ILiveRtdbValue<T>` | `onValue` wrapper; `{ app, defaultValue, onError }`. |
| `liveList<T>(pathOrRef, options?)` | `ILiveRtdbList<T>` | `onValue` list via `snapshot.forEach`; `{ keyField, app, onError }`. |

`pathOrRef` accepts a path string, `DatabaseReference`, or a `Query` (`query(ref, orderByChild('age'), limitToFirst(10))` works everywhere a path does).

## Live objects

```ts
const status = service.liveValue<string>('status/current', { defaultValue: 'idle' });
// status.data, status.loading, status.error

const members = service.liveList<Member>(`rooms/${roomId}/members`, { keyField: 'id' });
// members.data preserves forEach order; each entry gets the child key under `id`
```

`keyField` defaults to `'key'`; `keyField: false` keeps raw values. Both objects are tracked disposables with `unsubscribe()` and `dispose()`.

## @rtdbValue / @rtdbList

```ts
import { rtdbList, rtdbValue } from '@vheissu/aureliafire/database';

export class Room {
  public roomId = 'lobby';
  public busy = false;
  public loadError: Error | null = null;

  @rtdbValue<Settings>((vm) => `rooms/${vm.roomId}/settings`, {
    loadingProperty: 'busy',
    errorProperty: 'loadError',
  })
  public settings: Settings | null = null;

  @rtdbList<Member>((vm) => `rooms/${vm.roomId}/members`, { keyField: 'id' })
  public members: Member[] = [];
}
```

Path can be a string, `DatabaseReference`, `Query`, or a factory `(vm) => string | ref | Query | null` — VM properties read in the factory re-subscribe the listener when they change. `defaultValue` applies when the path resolves to `null`/`''` (lists default to `[]`).

## .rtdb / .rtdb-list binding commands

```html
<!-- binds the mapped value -->
<status-panel value.rtdb="'status/current'"></status-panel>
<span textcontent.rtdb="`rooms/${roomId}/name`"></span>

<!-- binds the mapped list -->
<member-list members.rtdb-list="'rooms/lobby/members'"></member-list>
```

The expression is evaluated in component scope and re-evaluated on change — `` `rooms/${roomId}` `` re-subscribes when `roomId` changes. Named app: `value.rtdb:admin="'settings'"`. Listeners unsubscribe on `unbind`.
