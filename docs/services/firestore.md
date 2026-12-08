# Cloud Firestore

`IFirestoreService` covers typed reads, writes, and live objects. The raw `Firestore` instance is `IFirestore` or `firestoreService.getFirestore()`.

## IFirestoreService

| Method | Returns | Notes |
|---|---|---|
| `getFirestore(appName?)` | `Firestore` | Raw SDK instance. |
| `docRef<T>(pathOrRef, { app, converter }?)` | `DocumentReference<T>` | Applies a converter when given. |
| `collectionRef<T>(pathOrRef, { app, converter }?)` | `CollectionReference<T>` | Applies a converter when given. |
| `getDoc<T>(pathOrRef, options?)` | `Promise<T \| null>` | One-shot read; `null` when missing, or `defaultValue` when passed. |
| `getCollection<T>(pathOrRef, options?)` | `Promise<T[]>` | One-shot collection/query read. |
| `liveDoc<T>(pathOrRef, options?)` | `ILiveDoc<T>` | `onSnapshot` wrapper, auto-disposed on app teardown. |
| `liveCollection<T>(pathOrRef, options?)` | `ILiveCollection<T>` | Same for collections/queries. |
| `addDoc<T>(pathOrRef, data, app?)` | `Promise<DocumentReference<T>>` | `addDoc`. |
| `setDoc<T>(pathOrRef, data, options?)` | `Promise<void>` | `SetOptions` supported (`merge`, `mergeFields`). |
| `updateDoc<T>(pathOrRef, data, app?)` | `Promise<void>` | `updateDoc`. |
| `deleteDoc(pathOrRef, app?)` | `Promise<void>` | `deleteDoc`. |

`pathOrRef` accepts a path string or an already-built `DocumentReference` / `CollectionReference` / `Query`.

## Options

`IFirestoreReadOptions<T>` (docs) and `IFirestoreCollectionOptions<T>` (collections) share most fields:

| Option | Type | Notes |
|---|---|---|
| `idField` | `string \| false` | Injects `snapshot.id` into the returned object. Defaults to the app config's `idField` (`'id'`); `false` disables. |
| `refField` | `string \| false` | Injects the `DocumentReference` into each result. Off by default. |
| `converter` | `FirestoreDataConverter<T>` | Applied to the ref before reading (per-document on collections). |
| `app` | `string` | Named app. |
| `defaultValue` | `T` | Returned when the doc doesn't exist (also seeds `liveDoc`/`liveCollection` data). |
| `onError` | `(error: Error) => void` | Called instead of throwing/emitting an unhandled error. |
| `constraints` | `QueryConstraint[]` | Collections only — `where`, `orderBy`, `limit`, ... |
| `query` | `(ref) => Query` | Collections only — build a query from the collection ref. Takes precedence over `constraints`. |

## Converters

Prefer `FirestoreDataConverter<T>` over casting `data()` — the converter runs inside the SDK's own read/write path, so writes get validated too:

```ts
import type { FirestoreDataConverter } from 'firebase/firestore';

interface Project { name: string; owner: string }

const projectConverter: FirestoreDataConverter<Project> = {
  toFirestore: (p) => ({ name: p.name, owner: p.owner }),
  fromFirestore: (snap) => snap.data() as Project,
};

const project = await service.getDoc<Project>('projects/p1', { converter: projectConverter });
```

## Live objects

`liveDoc` and `liveCollection` return reactive objects — bind `data` straight into templates:

```ts
const doc = service.liveDoc<Project>('projects/p1');
// doc.data, doc.loading, doc.error, doc.exists, doc.snapshot
// doc.unsubscribe() / doc.dispose()

const list = service.liveCollection<Project>('projects', {
  constraints: [where('owner', '==', uid), orderBy('name')],
});
// list.data, list.loading, list.error, list.empty, list.size, list.snapshot
```

Both are tracked disposables — `AppTask.deactivating` unsubscribes them, and `unsubscribe()` is idempotent.

## @firestoreDoc

```ts
import { firestoreDoc } from '@vheissu/aureliafire/firestore';

export class UserPage {
  public busy = false;
  public loadError: Error | null = null;
  public userId = 'abc';

  @firestoreDoc<UserDoc>((vm) => vm.userId ? `users/${vm.userId}` : null, {
    loadingProperty: 'busy',
    errorProperty: 'loadError',
    defaultValue: null,
  })
  public user: UserDoc | null = null;
}
```

- Static path (`'users/abc'`), `DocumentReference`, or a factory `(vm) => string | DocumentReference | null`.
- Factory: reactive VM properties read inside (`vm.userId`) re-subscribe the listener when they change. Return `null`/`''` to detach and reset to `defaultValue ?? null`.
- `loadingProperty` is `true` while the first snapshot is in flight, `false` on snapshot or error. `errorProperty` receives `Error | null`. `onError(err, vm)` fires alongside.
- `idField`/`refField`/`converter`/`app` behave like the read options.

## @firestoreCollection

```ts
export class TaskList {
  public projectId = 'p1';
  public showDone = false;

  @firestoreCollection<Task>((vm) => `projects/${vm.projectId}/tasks`, {
    query: (ref, vm) => query(ref, where('done', '==', vm.showDone)),
    defaultValue: [],
  })
  public tasks: Task[] = [];
}
```

Both the path factory and the `query` factory are tracked — flipping `vm.showDone` rebuilds the query, unsubscribes the old `onSnapshot`, and subscribes to the new one. `constraints: QueryConstraint[]` is the static alternative to `query`.

## .firestore binding command

`target.firestore="expression"` evaluates the expression in the component's scope, decides doc vs collection from the result, subscribes, and re-subscribes whenever a tracked VM property changes:

```html
<!-- doc path (even segment count) — binds the mapped doc -->
<div with.firestore="'users/alice'">${name}</div>

<!-- collection path (odd segment count) — binds the mapped array -->
<task-list tasks.firestore="'todos'"></task-list>

<!-- dynamic template expression re-subscribes on change -->
<task-list tasks.firestore="`projects/${projectId}/tasks`"></task-list>
```

Path strings with an even number of segments become a document subscription; odd counts become a collection subscription (`isDocumentPath`/`isCollectionPath`). The expression can also return a `DocumentReference`, `CollectionReference`, or `Query` built in the VM — same detection, same live updates. `null`/`undefined`/`''` resets the target to `null`.

Named app: `tasks.firestore:admin="'logs'"`. Listeners unsubscribe on `unbind`.

## timestamp value converter

`| timestamp` accepts a Firestore `Timestamp` (anything with `toDate()` or `{ seconds, nanoseconds }`), a `Date`, epoch milliseconds, or an ISO string. `null`/`undefined` renders as `''`.

```html
${task.createdAt | timestamp}                 <!-- locale date + time (default) -->
${task.createdAt | timestamp:'date'}          <!-- toLocaleDateString -->
${task.createdAt | timestamp:'time'}          <!-- toLocaleTimeString -->
${task.createdAt | timestamp:'iso'}           <!-- toISOString -->
${task.createdAt | timestamp:'relative'}      <!-- "3 hours ago" via Intl.RelativeTimeFormat -->
${task.createdAt | timestamp:'date-object'}   <!-- returns a Date for further formatting -->
```

A second argument overrides the locale: `| timestamp:'date':'de-DE'`.
