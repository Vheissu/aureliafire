# Cloud Storage

`IStorageService` covers download URLs, uploads with live progress, deletes, and listing. The raw `FirebaseStorage` instance is `IFirebaseStorage` or `storageService.getStorage()`.

## IStorageService

| Method | Returns | Notes |
|---|---|---|
| `getStorage(appName?)` | `FirebaseStorage` | Raw SDK instance. |
| `ref(path?, appName?)` | `StorageReference` | `ref(storage, path)`. |
| `getDownloadURL(pathOrRef, app?)` | `Promise<string>` | `getDownloadURL`. |
| `upload(pathOrRef, data, metadata?, app?)` | `IUploadTaskState` | `uploadBytesResumable` wrapped in a reactive state object. |
| `delete(pathOrRef, app?)` | `Promise<void>` | `deleteObject`. |
| `listAll(pathOrRef, app?)` | `Promise<ListResult>` | `listAll`. |

## Uploads

`upload` returns an `IUploadTaskState` — plain reactive properties plus controls:

```ts
const task = service.upload(`avatars/${uid}.png`, file);

// reactive state: bind straight into the template
task.progress          // 0–100
task.bytesTransferred  // number
task.totalBytes        // number
task.state             // TaskState | 'idle' | 'error'
task.downloadURL       // string | null once complete
task.error             // Error | null
task.snapshot          // latest UploadTaskSnapshot
await task.promise     // resolves to the download URL

task.pause(); task.resume(); task.cancel();
```

```html
<progress max="100" value.bind="task.progress"></progress>
<span>${task.bytesTransferred} / ${task.totalBytes}</span>
<img if.bind="task.downloadURL" src.bind="task.downloadURL">
```

## @storageUrl

```ts
import { storageUrl } from '@vheissu/aureliafire/storage';

export class Avatar {
  public userId = 'abc';
  public loading = false;

  @storageUrl((vm) => vm.userId ? `avatars/${vm.userId}.png` : null, {
    fallback: '/img/placeholder.png',
    loadingProperty: 'loading',
  })
  public url = '';
}
```

Resolves the path/`StorageReference` through `getDownloadURL` and writes the URL to the field. A factory is reactive — change `userId` and the URL re-resolves. Out-of-order resolutions are dropped via a version counter, so a slow first fetch can't overwrite a newer result. `fallback` is used when the path is empty or the fetch fails; `onError(err, vm)` fires alongside `errorProperty`.

## .storage binding command

`target.storage="expression"` resolves the evaluated path/ref to a download URL and writes it to the target property — `src`, `href`, whatever the attribute maps to:

```html
<img src.storage="'avatars/pic.png'">
<img src.storage="`avatars/${userId}.png`">
<a href.storage="'manual.pdf'">Manual</a>
```

The expression is re-evaluated on VM changes, stale `getDownloadURL` promises are ignored, and an empty/null result clears the target. Repeat resolves for the same value are skipped. Named app: `src.storage:admin="'logo.png'"`.
