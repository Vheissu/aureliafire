/**
 * Offline `firebase/auth` replacement for `vi.mock('firebase/auth', () => import('./mocks/auth'))`.
 * Drive auth state with `emitUser(auth, user)`; `getAuth` returns a stable
 * per-app auth object so the emulator WeakSet guard behaves realistically.
 */
import { vi } from 'vitest';

export interface MockAuth {
  app: object;
  __type: 'auth';
  currentUser: unknown;
}

const __authByApp = new Map<object, MockAuth>();
const __listeners = new Map<MockAuth, Set<(user: unknown) => void>>();

export const getAuth = vi.fn((app: object): MockAuth => {
  let auth = __authByApp.get(app);
  if (auth == null) {
    auth = { app, __type: 'auth', currentUser: null };
    __authByApp.set(app, auth);
    __listeners.set(auth, new Set());
  }
  return auth;
});

export const connectAuthEmulator = vi.fn();

export const onIdTokenChanged = vi.fn((auth: MockAuth, callback: (user: unknown) => void) => {
  const set = __listeners.get(auth) ?? new Set();
  __listeners.set(auth, set);
  set.add(callback);
  return vi.fn(() => { set.delete(callback); });
});
export const onAuthStateChanged = onIdTokenChanged;

/** Push an auth state change to every `onIdTokenChanged` listener on `auth`. */
export function emitUser(auth: MockAuth, user: unknown): void {
  auth.currentUser = user;
  for (const cb of [...(__listeners.get(auth) ?? [])]) {
    cb(user);
  }
}

/** Resolve the mock Auth object for a FirebaseApp (creating it if needed). */
export function authForApp(app: object): MockAuth {
  return getAuth(app);
}

export function makeUser(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const claims = (overrides.claims as Record<string, unknown> | undefined) ?? {};
  return {
    uid: 'uid-1',
    displayName: 'Test User',
    email: 'test@example.com',
    emailVerified: false,
    isAnonymous: false,
    getIdToken: vi.fn(async () => 'mock-id-token'),
    getIdTokenResult: vi.fn(async () => ({ token: 'mock-id-token', claims })),
    ...overrides,
  };
}

const cred = (auth: MockAuth, user: unknown) => {
  emitUser(auth, user);
  return Promise.resolve({ user });
};

export const signInWithEmailAndPassword = vi.fn((auth: MockAuth, _email: string, _pw: string) =>
  cred(auth, makeUser()));
export const createUserWithEmailAndPassword = vi.fn((auth: MockAuth, _email: string, _pw: string) =>
  cred(auth, makeUser()));
export const signInAnonymously = vi.fn((auth: MockAuth) =>
  cred(auth, makeUser({ isAnonymous: true, displayName: null, email: null })));
export const signInWithPopup = vi.fn((auth: MockAuth, _provider: unknown) =>
  cred(auth, makeUser()));
export const signInWithRedirect = vi.fn(async (_auth: MockAuth, _provider: unknown) => undefined as never);
export const signOut = vi.fn(async (auth: MockAuth) => { emitUser(auth, null); });
export const sendPasswordResetEmail = vi.fn(async (_auth: MockAuth, _email: string) => undefined);

export class GoogleAuthProvider {
  public static providerId = 'google.com';
  public providerId = 'google.com';
  public readonly scopes: string[] = [];
  public addScope(scope: string): this {
    this.scopes.push(scope);
    return this;
  }
}

export class OAuthProvider {
  public constructor(public readonly providerId: string) {}
  public readonly scopes: string[] = [];
  public addScope(scope: string): this {
    this.scopes.push(scope);
    return this;
  }
}

const __mocked = [
  getAuth, connectAuthEmulator, onIdTokenChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signInAnonymously, signInWithPopup,
  signInWithRedirect, signOut, sendPasswordResetEmail,
];

export function __reset(): void {
  __authByApp.clear();
  __listeners.clear();
  for (const fn of __mocked) {
    fn.mockClear();
  }
}
