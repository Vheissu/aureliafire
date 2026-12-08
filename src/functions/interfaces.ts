import { DI } from '@aurelia/kernel';
import type { Functions, HttpsCallableOptions } from 'firebase/functions';

export const IFirebaseFunctions = /*@__PURE__*/DI.createInterface<Functions>('IFirebaseFunctions');

export const IFunctionsService = /*@__PURE__*/DI.createInterface<IFunctionsService>('IFunctionsService');
export interface IFunctionsService {
  getFunctions(appName?: string): Functions;
  /** Returns an invoker for the named callable; each call returns the decoded result data. */
  callable<TData = unknown, TResult = unknown>(name: string, options?: HttpsCallableOptions & { app?: string }): (data?: TData) => Promise<TResult>;
  /** Invokes the named callable once and resolves with the decoded result data. */
  call<TData = unknown, TResult = unknown>(name: string, data?: TData, options?: HttpsCallableOptions & { app?: string }): Promise<TResult>;
}
