import { IContainer, Registration, type Constructable, type IRegistry } from '@aurelia/kernel';
import { AppTask } from '@aurelia/runtime-html';
import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import { FirebaseAppRegistry } from './app-registry';
import {
  DEFAULT_APP_NAME,
  IFirebaseApp,
  IFirebaseAppRegistry,
  type IFirebaseAppConfig,
  type IFirebaseConfiguration,
  type IFirebaseEmulatorConfig,
} from './interfaces';
import { normalizeAppConfig } from './utilities';
import { AuthService, resolveAuthForApp } from '../auth/auth-service';
import { IAuthService, IFirebaseAuth } from '../auth/interfaces';
import { FirestoreService, resolveFirestoreForApp } from '../firestore/firestore-service';
import { IFirestore, IFirestoreService } from '../firestore/interfaces';
import { DatabaseService, resolveDatabaseForApp } from '../database/database-service';
import { IDatabaseService, IFirebaseDatabase } from '../database/interfaces';
import { StorageService, resolveStorageForApp } from '../storage/storage-service';
import { IFirebaseStorage, IStorageService } from '../storage/interfaces';
import { FunctionsService, resolveFunctionsForApp } from '../functions/functions-service';
import { IFirebaseFunctions, IFunctionsService } from '../functions/interfaces';
import { AnalyticsService, resolveAnalyticsForApp } from '../analytics/analytics-service';
import { IAnalyticsService, IFirebaseAnalytics } from '../analytics/interfaces';
import { RemoteConfigService, resolveRemoteConfigForApp } from '../remote-config/remote-config-service';
import { IFirebaseRemoteConfig, IRemoteConfigService } from '../remote-config/interfaces';

import { AuthAttributePattern, AuthBindingBehavior, AuthBindingCommand, AuthBindingInstructionRenderer } from '../auth/auth-binding';
import { FirestoreAttributePattern, FirestoreBindingCommand, FirestoreBindingInstructionRenderer } from '../firestore/firestore-binding';
import { TimestampValueConverter } from '../firestore/timestamp-value-converter';
import { RtdbAttributePattern, RtdbBindingCommand, RtdbBindingInstructionRenderer, RtdbListBindingCommand, RtdbListBindingInstructionRenderer } from '../database/database-binding';
import { StorageAttributePattern, StorageBindingCommand, StorageBindingInstructionRenderer } from '../storage/storage-binding';
import { FirebaseAnalyticsCustomAttribute } from '../analytics/analytics-attribute';

const templatingResources: (IRegistry | Constructable)[] = [
  AuthAttributePattern,
  AuthBindingCommand,
  AuthBindingInstructionRenderer,
  AuthBindingBehavior,

  FirestoreAttributePattern,
  FirestoreBindingCommand,
  FirestoreBindingInstructionRenderer,
  TimestampValueConverter,

  RtdbAttributePattern,
  RtdbBindingCommand,
  RtdbListBindingCommand,
  RtdbBindingInstructionRenderer,
  RtdbListBindingInstructionRenderer,

  StorageAttributePattern,
  StorageBindingCommand,
  StorageBindingInstructionRenderer,

  FirebaseAnalyticsCustomAttribute,
];

export function createFirebaseConfiguration(defaultConfig: IFirebaseAppConfig = {}): IFirebaseConfiguration {
  const namedApps = new Map<string, IFirebaseAppConfig>();
  let registered = false;

  const defaultAppName = defaultConfig.name ?? DEFAULT_APP_NAME;

  const configuration: IFirebaseConfiguration = {
    register(c: IContainer) {
      Registration.singleton(IFirebaseAppRegistry, FirebaseAppRegistry).register(c);
      c.register(
        AppTask.creating(IContainer, container => {
          const registry = container.get(IFirebaseAppRegistry);
          registry.initializeFromConfig(defaultAppName, defaultConfig);
          for (const [name, appConfig] of namedApps) {
            registry.initializeFromConfig(name, appConfig);
          }
        }),
        AppTask.deactivating(IContainer, container => {
          container.get(IFirebaseAppRegistry).dispose();
        }),
        // The default app. Each Firebase SDK service below resolves lazily
        // through the registry, so requesting IFirestore never eagerly
        // initializes Auth, Database, Storage, etc.
        Registration.cachedCallback(IFirebaseApp, container => container.get(IFirebaseAppRegistry).getApp(defaultAppName)),
        Registration.cachedCallback(IFirebaseAuth, container => resolveAuthForApp(container.get(IFirebaseAppRegistry))),
        Registration.cachedCallback(IFirestore, container => resolveFirestoreForApp(container.get(IFirebaseAppRegistry))),
        Registration.cachedCallback(IFirebaseDatabase, container => resolveDatabaseForApp(container.get(IFirebaseAppRegistry))),
        Registration.cachedCallback(IFirebaseStorage, container => resolveStorageForApp(container.get(IFirebaseAppRegistry))),
        Registration.cachedCallback(IFirebaseFunctions, container => resolveFunctionsForApp(container.get(IFirebaseAppRegistry))),
        Registration.cachedCallback(IFirebaseAnalytics, container => resolveAnalyticsForApp(container.get(IFirebaseAppRegistry))),
        Registration.cachedCallback(IFirebaseRemoteConfig, container => resolveRemoteConfigForApp(container.get(IFirebaseAppRegistry))),
        Registration.singleton(IAuthService, AuthService),
        Registration.singleton(IFirestoreService, FirestoreService),
        Registration.singleton(IDatabaseService, DatabaseService),
        Registration.singleton(IStorageService, StorageService),
        Registration.singleton(IFunctionsService, FunctionsService),
        Registration.singleton(IAnalyticsService, AnalyticsService),
        Registration.singleton(IRemoteConfigService, RemoteConfigService),
        ...templatingResources,
      );
      registered = true;
    },

    withApp(name: string, config: FirebaseOptions | IFirebaseAppConfig): IFirebaseConfiguration {
      if (registered) {
        throw new Error('withApp can only be called before the configuration is registered.');
      }
      if (name === DEFAULT_APP_NAME || name === 'default') {
        throw new Error(`The app name "${name}" is reserved. Use FirebaseConfiguration.configure(...) for the default app.`);
      }
      namedApps.set(name, { ...normalizeAppConfig(config), name });
      return configuration;
    },

    withEmulators(emulators: boolean | IFirebaseEmulatorConfig = true): IFirebaseConfiguration {
      if (registered) {
        throw new Error('withEmulators can only be called before the configuration is registered.');
      }
      const existing = defaultConfig.emulators;
      defaultConfig.emulators = typeof existing === 'object' && typeof emulators === 'object'
        ? { ...existing, ...emulators }
        : emulators;
      return configuration;
    },
  };

  return configuration;
}

export const FirebaseConfiguration = {
  /**
   * Zero-config registration: discovers Firebase options from
   * `__FIREBASE_CONFIG__`, `VITE_FIREBASE_*` env vars or an existing app.
   */
  register(container: IContainer): void {
    createFirebaseConfiguration().register(container);
  },
  configure(config?: FirebaseOptions | FirebaseApp | IFirebaseAppConfig): IFirebaseConfiguration {
    return createFirebaseConfiguration(normalizeAppConfig(config));
  },
  customize(callback: (options: IFirebaseAppConfig) => void): IFirebaseConfiguration {
    const options: IFirebaseAppConfig = {};
    callback(options);
    return createFirebaseConfiguration(options);
  },
};

/** Alias familiar to `@aurelia/state` users (`StateDefaultConfiguration`). */
export const FirebaseDefaultConfiguration = FirebaseConfiguration;
