import { type IDisposable, resolve } from '@aurelia/kernel';
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type AuthProvider,
  type ParsedToken,
  type User,
  type UserCredential,
} from 'firebase/auth';
import type { FirebaseApp } from 'firebase/app';
import { DEFAULT_APP_NAME, IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { resolveEmulatorHostPort } from '../core/utilities';
import type { IAuthService, IAuthState } from './interfaces';

/** @internal */
export function resolveAuthForApp(registry: IFirebaseAppRegistry, appName?: string): Auth {
  return registry.getService<Auth>('auth', appName, (app: FirebaseApp, config: IFirebaseAppConfig) => {
    const auth = config.auth?.(app) ?? getAuth(app);
    const emulator = resolveEmulatorHostPort(config.emulators ?? false, 'auth');
    if (emulator != null && !registry.isEmulatorConnected(auth)) {
      if (typeof emulator === 'string') {
        connectAuthEmulator(auth, emulator);
      } else {
        connectAuthEmulator(auth, `http://${emulator.host}:${emulator.port}`, { disableWarnings: emulator.disableWarnings ?? false });
      }
      registry.markEmulatorConnected(auth);
    }
    return auth;
  });
}

export class AuthService implements IAuthService {
  public user: User | null = null;
  public isLoading = true;
  public idToken: string | null = null;
  public claims: ParsedToken | null = null;

  public readonly auth: Auth;
  public readonly ready: Promise<User | null>;

  private readonly _subscribers = new Set<(state: IAuthState) => void>();
  private readonly _appServices = new Map<string, AuthService>();
  /** @internal */
  private _unsubscribe: (() => void) | null = null;
  /** @internal */
  private _resolveReady!: (user: User | null) => void;
  /** @internal */
  private _readyResolved = false;
  /** @internal */
  private _tokenSeq = 0;

  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
    private readonly _appName?: string,
  ) {
    this.auth = resolveAuthForApp(this._registry, this._appName);
    this.ready = new Promise<User | null>(resolvePromise => {
      this._resolveReady = resolvePromise;
    });
    // onIdTokenChanged covers sign-in, sign-out and token refresh alike.
    this._unsubscribe = onIdTokenChanged(this.auth, user => {
      this._onUserChanged(user);
    });
    this._registry.trackDisposable(this);
  }

  public get isAuthenticated(): boolean {
    return this.user !== null;
  }

  public forApp(appName?: string): IAuthService {
    if (appName == null || appName === DEFAULT_APP_NAME || appName === 'default' || appName === this._appName) {
      return this;
    }
    let service = this._appServices.get(appName);
    if (service == null) {
      service = new AuthService(this._registry, appName);
      this._appServices.set(appName, service);
    }
    return service;
  }

  public signInWithEmail(email: string, password: string): Promise<UserCredential> {
    return signInWithEmailAndPassword(this.auth, email, password);
  }

  public signUpWithEmail(email: string, password: string): Promise<UserCredential> {
    return createUserWithEmailAndPassword(this.auth, email, password);
  }

  public signInWithGoogle(scopes?: string[]): Promise<UserCredential> {
    const provider = new GoogleAuthProvider();
    for (const scope of scopes ?? []) {
      provider.addScope(scope);
    }
    return signInWithPopup(this.auth, provider);
  }

  public signInWithPopup(provider: AuthProvider): Promise<UserCredential> {
    return signInWithPopup(this.auth, provider);
  }

  public signInWithRedirect(provider: AuthProvider): Promise<never> {
    return signInWithRedirect(this.auth, provider);
  }

  public signInAnonymously(): Promise<UserCredential> {
    return signInAnonymously(this.auth);
  }

  public signOut(): Promise<void> {
    return signOut(this.auth);
  }

  public sendPasswordReset(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email);
  }

  public async getIdToken(forceRefresh?: boolean): Promise<string | null> {
    const token = await this.user?.getIdToken(forceRefresh) ?? null;
    if (this.user != null) {
      this.idToken = token;
    }
    return token;
  }

  public async getClaims(forceRefresh?: boolean): Promise<ParsedToken | null> {
    const result = await this.user?.getIdTokenResult(forceRefresh) ?? null;
    if (result != null && this.user != null) {
      this.idToken = result.token;
      this.claims = result.claims;
    }
    return result?.claims ?? null;
  }

  public subscribe(callback: (state: IAuthState) => void): IDisposable {
    this._subscribers.add(callback);
    callback(this._snapshot());
    return { dispose: () => this._subscribers.delete(callback) };
  }

  public dispose(): void {
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._subscribers.clear();
  }

  /** @internal */
  private _onUserChanged(user: User | null): void {
    const seq = ++this._tokenSeq;
    this.user = user;
    this.isLoading = false;

    if (!this._readyResolved) {
      this._readyResolved = true;
      this._resolveReady(user);
    }

    if (user == null) {
      this.idToken = null;
      this.claims = null;
      this._notify();
      return;
    }

    // Skip subscribers once now and again after token/claims land; the
    // sequence guard keeps a stale fetch from clobbering a later sign-out.
    this._notify();
    void user.getIdTokenResult().then(result => {
      if (seq !== this._tokenSeq || this.user == null) {
        return;
      }
      this.idToken = result.token;
      this.claims = result.claims;
      this._notify();
    }).catch(() => {
      // Offline or mocked token fetches should never surface as unhandled
      // rejections; the next state emission retries.
    });
  }

  /** @internal */
  private _snapshot(): IAuthState {
    return {
      user: this.user,
      isAuthenticated: this.isAuthenticated,
      isLoading: this.isLoading,
      idToken: this.idToken,
      claims: this.claims,
    };
  }

  /** @internal */
  private _notify(): void {
    const state = this._snapshot();
    for (const callback of this._subscribers) {
      callback(state);
    }
  }
}
