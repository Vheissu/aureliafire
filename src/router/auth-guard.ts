import { Registration, type Constructable, type IContainer, type IRegistry } from '@aurelia/kernel';
import { ILifecycleHooks, LifecycleHooks } from '@aurelia/runtime-html';
import type { Params, RouteNode } from '@aurelia/router';
import type { ParsedToken, User } from 'firebase/auth';
import { IAuthService } from '../auth/interfaces';
import { attachComponentDependencies } from '../core/utilities';

export type AuthPipeResult = boolean | string;
export type AuthPipe = (user: User | null, context: IAuthGuardContext) => AuthPipeResult | Promise<AuthPipeResult>;

export interface IAuthGuardContext {
  authService: IAuthService;
  params: Params;
  next: RouteNode;
  current: RouteNode | null;
}

/** Allows navigation only when a user is signed in; otherwise redirects. */
export function redirectUnauthorizedTo(redirectPath: string): AuthPipe {
  return user => user != null ? true : redirectPath;
}

/** Allows navigation only for signed-out users; signed-in users redirect. */
export function redirectLoggedInTo(redirectPath: string): AuthPipe {
  return user => user == null ? true : redirectPath;
}

/** Allows navigation only when the user's email is verified. */
export function emailVerified(redirectPath: string | false = false): AuthPipe {
  return user => user?.emailVerified === true ? true : redirectPath;
}

/** Allows navigation only when the user's ID token carries the claim. */
export function hasCustomClaim(claim: string, redirectPath: string | false = false): AuthPipe {
  return async (_user, context) =>
    (await context.authService.getClaims())?.[claim] ? true : redirectPath;
}

/** Allows navigation only when `predicate` accepts the user's claims. */
export function customClaims(
  predicate: (claims: ParsedToken | null, user: User | null) => boolean | Promise<boolean>,
  redirectPath: string | false = false,
): AuthPipe {
  return async (user, context) =>
    (await predicate(await context.authService.getClaims(), user)) ? true : redirectPath;
}

/**
 * Creates a route lifecycle guard usable via route `dependencies`
 * (`@route({ dependencies: [authGuard(...)] })` or `static dependencies`).
 * Each pipe runs in sequence; the first non-`true` result (`false` or a
 * redirect path string) wins. With no pipe, a user must simply be signed in.
 */
export function authGuard(pipe?: AuthPipe | AuthPipe[], options?: { app?: string }): IRegistry {
  const pipes = pipe == null ? null : Array.isArray(pipe) ? pipe : [pipe];
  return {
    register(c: IContainer): void {
      // A fresh hook per container: the same decorated component class can be
      // registered in multiple containers (SSR, parallel fixtures).
      Registration.instance(ILifecycleHooks, new AuthGuardHook(c, pipes, options)).register(c);
    },
  };
}

class AuthGuardHook {
  public constructor(
    private readonly _container: IContainer,
    private readonly _pipes: AuthPipe[] | null,
    private readonly _options: { app?: string } | undefined,
  ) {}

  public async canLoad(_vm: object, params: Params, next: RouteNode, current: RouteNode | null): Promise<boolean | string> {
    const authService = this._container.get(IAuthService).forApp(this._options?.app);
    await authService.ready;
    const context: IAuthGuardContext = { authService, params, next, current };
    for (const pipe of this._pipes ?? [defaultPipe]) {
      const result = await pipe(authService.user, context);
      if (result !== true) {
        return result;
      }
    }
    return true;
  }
}

const defaultPipe: AuthPipe = user => user !== null;

LifecycleHooks.define({}, AuthGuardHook);

type RouteClassDecorator = (target: Constructable, context: ClassDecoratorContext) => void;

/**
 * Class decorator: route loads only for signed-in users, optionally
 * redirecting anonymous users to `redirectTo`.
 */
export function requireAuth(redirectTo?: string, options?: { app?: string }): RouteClassDecorator {
  return (_target, context) => {
    attachComponentDependencies(context.metadata, [
      authGuard(redirectTo != null ? redirectUnauthorizedTo(redirectTo) : undefined, options),
    ]);
  };
}

/**
 * Class decorator: route loads only for signed-out users, optionally
 * redirecting signed-in users to `redirectTo`.
 */
export function requireGuest(redirectTo?: string, options?: { app?: string }): RouteClassDecorator {
  return (_target, context) => {
    attachComponentDependencies(context.metadata, [
      authGuard(redirectTo != null ? redirectLoggedInTo(redirectTo) : (u => u === null), options),
    ]);
  };
}

/**
 * Class decorator: requires a signed-in user carrying `claim`, with an
 * optional redirect for unauthorized users.
 */
export function requireClaim(claim: string, redirectTo?: string | false, options?: { app?: string }): RouteClassDecorator {
  return (_target, context) => {
    attachComponentDependencies(context.metadata, [
      authGuard([
        redirectTo != null && redirectTo !== false ? redirectUnauthorizedTo(redirectTo) : (u => u !== null),
        hasCustomClaim(claim, redirectTo ?? false),
      ], options),
    ]);
  };
}

/** Generic class decorator for custom pipe chains. */
export function firebaseAuthGuard(pipe: AuthPipe | AuthPipe[], options?: { app?: string }): RouteClassDecorator {
  return (_target, context) => {
    attachComponentDependencies(context.metadata, [authGuard(pipe, options)]);
  };
}
