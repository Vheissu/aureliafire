import { DI, type IDisposable } from '@aurelia/kernel';
import type { Auth, AuthProvider, ParsedToken, User, UserCredential } from 'firebase/auth';

export const IFirebaseAuth = /*@__PURE__*/DI.createInterface<Auth>('IFirebaseAuth');

export interface IAuthState {
  readonly user: User | null;
  readonly isAuthenticated: boolean;
  readonly isLoading: boolean;
  readonly idToken: string | null;
  readonly claims: ParsedToken | null;
}

export const IAuthService = /*@__PURE__*/DI.createInterface<IAuthService>('IAuthService');
export interface IAuthService {
  user: User | null;
  isLoading: boolean;
  idToken: string | null;
  claims: ParsedToken | null;
  readonly isAuthenticated: boolean;
  /** Resolves with the user (or `null`) on the first auth state emission. */
  readonly ready: Promise<User | null>;
  readonly auth: Auth;

  /** Returns a service bound to a named app (`this` for the default app). */
  forApp(appName?: string): IAuthService;

  signInWithEmail(email: string, password: string): Promise<UserCredential>;
  signUpWithEmail(email: string, password: string): Promise<UserCredential>;
  signInWithGoogle(scopes?: string[]): Promise<UserCredential>;
  signInWithPopup(provider: AuthProvider): Promise<UserCredential>;
  signInWithRedirect(provider: AuthProvider): Promise<never>;
  signInAnonymously(): Promise<UserCredential>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  getIdToken(forceRefresh?: boolean): Promise<string | null>;
  getClaims(forceRefresh?: boolean): Promise<ParsedToken | null>;
  subscribe(callback: (state: IAuthState) => void): IDisposable;
  dispose(): void;
}
