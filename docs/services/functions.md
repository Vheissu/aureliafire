# Cloud Functions

`IFunctionsService` wraps `httpsCallable`. The raw `Functions` instance is `IFirebaseFunctions` or `functionsService.getFunctions()`.

## IFunctionsService

| Method | Returns | Notes |
|---|---|---|
| `getFunctions(appName?)` | `Functions` | Raw SDK instance. |
| `callable<TData, TResult>(name, options?)` | `(data?: TData) => Promise<TResult>` | Reusable invoker. |
| `call<TData, TResult>(name, data?, options?)` | `Promise<TResult>` | One-shot invoke; resolves to the decoded `result.data`. |

`options` is `HttpsCallableOptions & { app?: string }` — `timeout`, `limitedUseAppCheckTokens`, plus the named app.

```ts
const fn = resolve(IFunctionsService);

const total = await fn.call<{ items: string[] }, number>('checkout', { items });

const greet = fn.callable<{ name: string }, string>('greet', { timeout: 5000 });
await greet({ name: 'Ada' });
await greet({ name: 'Grace' });
```

## Region and custom domain

```ts
FirebaseConfiguration.customize((config) => {
  config.functionsRegionOrCustomDomain = 'europe-west1';
  // or take over entirely:
  config.functions = (app) => getFunctions(app, 'https://functions.example.com');
});
```

## @callable

Binds a component field to a prepared invoker:

```ts
import { callable } from '@vheissu/aureliafire/functions';

interface CheckoutData { items: string[] }

export class Cart {
  @callable<CheckoutData, { total: number }>('checkout')
  public checkout!: (data?: CheckoutData) => Promise<{ total: number }>;
}
```

The field is assigned in `bind()` and cleared in `unbind()`. Options (`timeout`, `app`, …) go in the second argument:

```ts
@callable('report', { timeout: 10_000, app: 'admin' })
public report!: () => Promise<Report>;
```

## Emulator

`emulators: { functions: ['127.0.0.1', 5001] }` (or `emulators: true`) connects the emulator on first resolution — see [Emulators](../guide/emulators).
