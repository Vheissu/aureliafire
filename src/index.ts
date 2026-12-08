export {
  DEFAULT_APP_NAME,
  IFirebaseApp,
  IFirebaseAppRegistry,
  type FirebaseServiceKind,
  type IFirebaseConfiguration,
  type IFirebaseEmulatorConfig,
  type IFirebaseAppConfig,
} from './core/interfaces';
export {
  DEFAULT_EMULATORS,
  isFirebaseApp,
  isFirebaseOptions,
  normalizeAppConfig,
  resolveAutoFirebaseOptions,
  resolveEmulatorHostPort,
  attachComponentDependencies,
  isBrowser,
  isDocumentPath,
  isCollectionPath,
} from './core/utilities';
export { FirebaseAppRegistry } from './core/app-registry';
export {
  FirebaseConfiguration,
  FirebaseDefaultConfiguration,
  createFirebaseConfiguration,
} from './core/configuration';

export * from './auth';
export * from './firestore';
export * from './database';
export * from './storage';
export * from './functions';
export * from './analytics';
export * from './remote-config';
