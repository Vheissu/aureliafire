import { resolve } from '@aurelia/kernel';
import type { FirebaseApp } from 'firebase/app';
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
  type Functions,
  type HttpsCallableOptions,
} from 'firebase/functions';
import { IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { resolveEmulatorHostPort } from '../core/utilities';
import type { IFunctionsService } from './interfaces';

/** @internal */
export function resolveFunctionsForApp(registry: IFirebaseAppRegistry, appName?: string): Functions {
  return registry.getService<Functions>('functions', appName, (app: FirebaseApp, config: IFirebaseAppConfig) => {
    const functions = config.functions?.(app)
      ?? (config.functionsRegionOrCustomDomain != null
        ? getFunctions(app, config.functionsRegionOrCustomDomain)
        : getFunctions(app));
    const emulator = resolveEmulatorHostPort(config.emulators ?? false, 'functions');
    if (emulator != null && typeof emulator !== 'string' && !registry.isEmulatorConnected(functions)) {
      connectFunctionsEmulator(functions, emulator.host, emulator.port);
      registry.markEmulatorConnected(functions);
    }
    return functions;
  });
}

export class FunctionsService implements IFunctionsService {
  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
  ) {}

  public getFunctions(appName?: string): Functions {
    return resolveFunctionsForApp(this._registry, appName);
  }

  public callable<TData = unknown, TResult = unknown>(
    name: string,
    options?: HttpsCallableOptions & { app?: string },
  ): (data?: TData) => Promise<TResult> {
    const { app, ...callableOptions } = options ?? {};
    const invoke = httpsCallable<TData | undefined, TResult>(this.getFunctions(app), name, callableOptions);
    return async (data?: TData) => (await invoke(data)).data;
  }

  public call<TData = unknown, TResult = unknown>(
    name: string,
    data?: TData,
    options?: HttpsCallableOptions & { app?: string },
  ): Promise<TResult> {
    return this.callable<TData, TResult>(name, options)(data);
  }
}
