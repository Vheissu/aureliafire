import { camelCase, type IDisposable, registrableMetadataKey, resolve, type IServiceLocator, isString, type Writable } from '@aurelia/kernel';
import { type IsBindingBehavior, type IExpressionParser, type ExpressionType } from '@aurelia/expression-parser';
import {
  type IAccessor,
  type IAstEvaluator,
  type IObserverLocator,
  type IObserverLocatorBasedConnectable,
  type IOverrideContext,
  type ISubscriber,
  Scope,
  astBind,
  astEvaluate,
  astUnbind,
  connectable,
} from '@aurelia/runtime';
import {
  BindingBehavior,
  BindingMode,
  type IBinding,
  type IBindingController,
  IHydratableController,
  IPlatform,
  mixinAstEvaluator,
  mixingBindingLimited,
  renderer,
  type IRenderer,
} from '@aurelia/runtime-html';
import {
  AttributePattern,
  AttrSyntax,
  IAttrMapper,
  type BindingCommandInstance,
  type BindingCommandStaticAuDefinition,
  type ICommandBuildInfo,
  type IInstruction,
} from '@aurelia/template-compiler';
import { IAuthService, type IAuthState } from './interfaces';

/** Third-party instruction range 210-219 (0-199 reserved for core). */
export const itAuthBinding = 210;
export const itFirestoreBinding = 211;
export const itRtdbBinding = 212;
export const itRtdbListBinding = 213;
export const itStorageBinding = 214;

export class AuthAttributePattern {
  public static [Symbol.metadata] = {
    [registrableMetadataKey]: /*@__PURE__*/AttributePattern.create(
      [
        { pattern: 'PART.auth:PART', symbols: '.:' },
      ],
      AuthAttributePattern
    )
  };

  public 'PART.auth:PART'(rawName: string, rawValue: string, parts: readonly string[]): AttrSyntax {
    return new AttrSyntax(rawName, rawValue, parts[0], 'auth', parts.slice(2));
  }
}

export class AuthBindingCommand implements BindingCommandInstance {
  public static readonly $au: BindingCommandStaticAuDefinition = {
    type: 'binding-command',
    name: 'auth',
  };

  public get ignoreAttr() { return false; }

  public build(info: ICommandBuildInfo, parser: IExpressionParser, attrMapper: IAttrMapper): IInstruction {
    const attr = info.attr;
    let target = attr.target;
    let value = attr.rawValue;
    value = value === '' ? camelCase(target) : value;
    if (info.bindable == null) {
      target = attrMapper.map(info.node, target)
        ?? camelCase(target);
    } else {
      target = info.bindable.name;
    }
    return new AuthBindingInstruction(value, target, info.attr.parts?.[0]);
  }
}

export class AuthBindingInstruction {
  public readonly type = itAuthBinding;
  public constructor(
    public from: string | IsBindingBehavior,
    public to: string,
    public appName?: string,
  ) {}
}

export const AuthBindingInstructionRenderer = /*@__PURE__*/ renderer(class AuthBindingInstructionRenderer implements IRenderer {
  public readonly target = itAuthBinding;

  /** @internal */ public readonly _authService = resolve(IAuthService);

  public render(
    renderingCtrl: IHydratableController,
    target: object,
    instruction: AuthBindingInstruction,
    platform: IPlatform,
    exprParser: IExpressionParser,
    observerLocator: IObserverLocator,
  ): void {
    const ast = ensureExpression(exprParser, instruction.from, 'IsFunction');

    renderingCtrl.addBinding(new AuthBinding(
      renderingCtrl,
      renderingCtrl.container,
      observerLocator,
      ast,
      instructionTarget(target),
      instruction.to,
      this._authService.forApp(instruction.appName),
      renderingCtrl.strict ?? false,
    ));
  }
}, null!);

/** @internal */
export function createAuthBindingScope(state: IAuthState, scope: Scope): Scope {
  const overrideContext = { bindingContext: state };
  const authScope = Scope.create(state, overrideContext, true);
  authScope.parent = scope;
  return authScope;
}

/** @internal */
export function authStateSnapshot(auth: IAuthService): IAuthState {
  return {
    user: auth.user,
    isAuthenticated: auth.isAuthenticated,
    isLoading: auth.isLoading,
    idToken: auth.idToken,
    claims: auth.claims,
  };
}

/**
 * A binding connecting auth state to a target property. The auth state
 * (`user`, `isAuthenticated`, `isLoading`, `idToken`, `claims`) sits in the
 * binding scope's binding context, so expressions like `user.displayName`
 * resolve directly while component properties remain reachable via `$parent`.
 */
export interface AuthBinding extends IAstEvaluator, IObserverLocatorBasedConnectable, IServiceLocator { }
export class AuthBinding implements IBinding, ISubscriber {
  static {
    connectable(AuthBinding, null!);
    mixinAstEvaluator(AuthBinding);
    mixingBindingLimited(AuthBinding, () => 'updateTarget');
  }

  public isBound = false;

  /** @internal */
  public readonly oL: IObserverLocator;

  /** @internal */
  public l: IServiceLocator;

  /** @internal */
  public _scope?: Scope | undefined;

  public ast: IsBindingBehavior;
  private readonly target: object;
  private readonly targetProperty: PropertyKey;

  /** @internal */ private _authService: IAuthService;
  /** @internal */ private _targetObserver!: IAccessor;
  /** @internal */ private _value: unknown = void 0;
  /** @internal */ private _sub?: IDisposable = void 0;
  /** @internal */ private _valueSub?: IDisposable | { unsubscribe(): void } | (() => void) = void 0;
  /** @internal */ private _updateCount = 0;
  /** @internal */ private _originalScope?: Scope;

  // see Listener binding for explanation
  /** @internal */
  public readonly boundFn = false;

  public strict: boolean;

  public mode: BindingMode = BindingMode.toView;

  public constructor(
    _controller: IBindingController,
    locator: IServiceLocator,
    observerLocator: IObserverLocator,
    ast: IsBindingBehavior,
    target: object,
    prop: PropertyKey,
    authService: IAuthService,
    strict: boolean,
  ) {
    this.l = locator;
    this._authService = authService;
    this.oL = observerLocator;
    this.ast = ast;
    this.target = target;
    this.targetProperty = prop;
    this.strict = strict;
  }

  public updateTarget(value: unknown): void {
    const targetAccessor = this._targetObserver;
    const target = this.target;
    const prop = this.targetProperty;
    const updateCount = this._updateCount++;
    const isCurrentValue = () => updateCount === this._updateCount - 1;
    this._unsubValue();

    if (isSubscribable(value)) {
      this._valueSub = value.subscribe($value => {
        if (isCurrentValue()) {
          targetAccessor.setValue($value, target, prop);
        }
      });
      return;
    }

    if (value instanceof Promise) {
      void value.then($value => {
        if (isCurrentValue()) {
          targetAccessor.setValue($value, target, prop);
        }
      }, () => {/* async auth projections that reject leave the last value */});
      return;
    }

    targetAccessor.setValue(value, target, prop);
  }

  public bind(scope: Scope): void {
    if (this.isBound) {
      return;
    }
    astBind(this.ast, scope, this);
    this._originalScope = scope;
    this._targetObserver = this.oL.getAccessor(this.target, this.targetProperty);
    this.updateTarget(this._value = astEvaluate(
      this.ast,
      this._scope = createAuthBindingScope(authStateSnapshot(this._authService), scope),
      this,
      this.mode > BindingMode.oneTime ? this : null),
    );
    this._sub = this._authService.subscribe(state => { this._onAuthState(state); });
    this.isBound = true;
  }

  public unbind(): void {
    if (!this.isBound) {
      return;
    }
    this.isBound = false;
    this._unsubValue();
    this._sub?.dispose();
    this._sub = void 0;
    // also disregard incoming future value of promise resolution if any
    this._updateCount++;
    this.obs.clearAll();
    astUnbind(this.ast, this._scope!, this);
    this._scope = void 0;
  }

  public handleChange(newValue: unknown): void {
    if (!this.isBound) return;

    const obsRecord = this.obs;
    obsRecord.version++;
    newValue = astEvaluate(this.ast, this._scope!, this, this);
    obsRecord.clear();

    this.updateTarget(newValue);
  }

  /**
   * Point this binding at a different `IAuthService` (e.g. a named app via
   * the `auth` binding behavior).
   */
  public useAuth(authService: IAuthService): void {
    if (this._authService === authService) {
      return;
    }
    this._sub?.dispose();
    this._authService = authService;
    this._scope = createAuthBindingScope(authStateSnapshot(authService), this._originalScope!);
    // subscribe emits synchronously, so _scope must already be updated
    this._sub = authService.subscribe(state => { this._onAuthState(state); });
  }

  /** @internal */
  private _onAuthState(state: IAuthState): void {
    if (!this.isBound) return;

    const _scope = this._scope!;
    const overrideContext = _scope.overrideContext as Writable<IOverrideContext>;
    _scope.bindingContext = overrideContext.bindingContext = state as unknown as object;
    const value = astEvaluate(
      this.ast,
      _scope,
      this,
      this.mode > BindingMode.oneTime ? this : null
    );

    if (value === this._value) {
      return;
    }
    this._value = value;
    this.updateTarget(value);
  }

  /** @internal */
  private _unsubValue(): void {
    const sub = this._valueSub;
    if (typeof sub === 'function') {
      sub();
    } else if (sub !== void 0) {
      (sub as IDisposable).dispose?.();
      (sub as { unsubscribe(): void }).unsubscribe?.();
    }
    this._valueSub = void 0;
  }
}

/**
 * The `& auth` binding behavior: evaluates the host binding in the auth scope
 * so `${user.displayName & auth}` and `if.bind="isAuthenticated & auth"` work
 * on any binding, including interpolations and `let` bindings.
 */
export class AuthBindingBehavior {
  /** @internal */ private readonly _authService = resolve(IAuthService);
  /** @internal */ private readonly _subs: WeakMap<IBinding, AuthSubscriber> = new WeakMap();

  public bind(scope: Scope, binding: IBinding, appName?: string | IAuthService): void {
    const authService = appName == null || isString(appName)
      ? this._authService.forApp(appName)
      : appName;

    if (binding instanceof AuthBinding) {
      binding.useAuth(authService);
      return;
    }

    const sub = this._subs.get(binding);
    if (sub != null) {
      sub.stop();
    }

    const effectiveScope = createAuthBindingScope(authStateSnapshot(authService), scope);
    const subscriber = new AuthSubscriber(binding, effectiveScope, authService);
    this._subs.set(binding, subscriber);
    subscriber.start();
    binding.useScope?.(effectiveScope);
  }

  public unbind(_scope: Scope, binding: IBinding): void {
    const sub = this._subs.get(binding);
    if (sub != null) {
      sub.stop();
    }
    this._subs.delete(binding);
  }
}
BindingBehavior.define('auth', AuthBindingBehavior);

class AuthSubscriber {
  private _sub?: IDisposable;

  public constructor(
    private readonly _binding: IBinding,
    public scope: Scope,
    private readonly _authService: IAuthService,
  ) {}

  public start(): void {
    // subscribe emits the current state synchronously, before the caller's
    // useScope — skip that first emission so handleChange only fires on real changes
    let initial = true;
    this._sub = this._authService.subscribe(state => {
      if (initial) {
        initial = false;
        return;
      }
      const overrideContext = this.scope.overrideContext as Writable<IOverrideContext>;
      this.scope.bindingContext = overrideContext.bindingContext = state as unknown as object;
      (this._binding as unknown as ISubscriber).handleChange?.(undefined, undefined);
    });
  }

  public stop(): void {
    this._sub?.dispose();
    this._sub = void 0;
  }
}

/** Attribute instructions receive a `Controller` as target; unwrap its view-model. */
function instructionTarget(target: object): object {
  return (target as { viewModel?: object }).viewModel ?? target;
}

function isSubscribable(v: unknown): v is { subscribe(cb: (res: unknown) => void): IDisposable | { unsubscribe(): void } | (() => void) } {
  return v instanceof Object && 'subscribe' in (v as object);
}

function ensureExpression<TFrom>(parser: IExpressionParser, srcOrExpr: TFrom, expressionType: ExpressionType): Exclude<TFrom, string> {
  if (typeof srcOrExpr === 'string') {
    return parser.parse(srcOrExpr, expressionType) as unknown as Exclude<TFrom, string>;
  }
  return srcOrExpr as Exclude<TFrom, string>;
}
