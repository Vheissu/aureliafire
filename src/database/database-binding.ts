import { camelCase, registrableMetadataKey, resolve, type IServiceLocator } from '@aurelia/kernel';
import { type IsBindingBehavior, type IExpressionParser, type ExpressionType } from '@aurelia/expression-parser';
import {
  type IAccessor,
  type IAstEvaluator,
  type IObserverLocator,
  type IObserverLocatorBasedConnectable,
  type ISubscriber,
  Scope,
  astBind,
  astEvaluate,
  astUnbind,
  connectable,
} from '@aurelia/runtime';
import {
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
import { onValue, ref, type Query, type Unsubscribe } from 'firebase/database';
import { itRtdbBinding, itRtdbListBinding } from '../auth/auth-binding';
import { IDatabaseService } from './interfaces';

export class RtdbAttributePattern {
  public static [Symbol.metadata] = {
    [registrableMetadataKey]: /*@__PURE__*/AttributePattern.create(
      [
        { pattern: 'PART.rtdb:PART', symbols: '.:' },
        { pattern: 'PART.rtdb-list:PART', symbols: '.:' },
      ],
      RtdbAttributePattern
    )
  };

  public 'PART.rtdb:PART'(rawName: string, rawValue: string, parts: readonly string[]): AttrSyntax {
    return new AttrSyntax(rawName, rawValue, parts[0], 'rtdb', parts.slice(2));
  }

  public 'PART.rtdb-list:PART'(rawName: string, rawValue: string, parts: readonly string[]): AttrSyntax {
    return new AttrSyntax(rawName, rawValue, parts[0], 'rtdb-list', parts.slice(2));
  }
}

export class RtdbBindingCommand implements BindingCommandInstance {
  public static readonly $au: BindingCommandStaticAuDefinition = {
    type: 'binding-command',
    name: 'rtdb',
  };

  public get ignoreAttr() { return false; }

  public build(info: ICommandBuildInfo, parser: IExpressionParser, attrMapper: IAttrMapper): IInstruction {
    return new RtdbBindingInstruction(...buildParts(info, attrMapper));
  }
}

export class RtdbListBindingCommand implements BindingCommandInstance {
  public static readonly $au: BindingCommandStaticAuDefinition = {
    type: 'binding-command',
    name: 'rtdb-list',
  };

  public get ignoreAttr() { return false; }

  public build(info: ICommandBuildInfo, parser: IExpressionParser, attrMapper: IAttrMapper): IInstruction {
    return new RtdbListBindingInstruction(...buildParts(info, attrMapper));
  }
}

function buildParts(info: ICommandBuildInfo, attrMapper: IAttrMapper): [string, string, string?] {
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
  return [value, target, info.attr.parts?.[0]];
}

export class RtdbBindingInstruction {
  public readonly type = itRtdbBinding;
  public constructor(
    public from: string | IsBindingBehavior,
    public to: string,
    public appName?: string,
  ) {}
}

export class RtdbListBindingInstruction {
  public readonly type = itRtdbListBinding;
  public constructor(
    public from: string | IsBindingBehavior,
    public to: string,
    public appName?: string,
  ) {}
}

export const RtdbBindingInstructionRenderer = /*@__PURE__*/ renderer(class RtdbBindingInstructionRenderer implements IRenderer {
  public readonly target = itRtdbBinding;

  /** @internal */ public readonly _service = resolve(IDatabaseService);

  public render(
    renderingCtrl: IHydratableController,
    target: object,
    instruction: RtdbBindingInstruction,
    platform: IPlatform,
    exprParser: IExpressionParser,
    observerLocator: IObserverLocator,
  ): void {
    const ast = ensureExpression(exprParser, instruction.from, 'IsProperty');
    renderingCtrl.addBinding(new RtdbBinding(
      renderingCtrl,
      renderingCtrl.container,
      observerLocator,
      ast,
      instructionTarget(target),
      instruction.to,
      this._service.getDatabase(instruction.appName),
      'value',
      renderingCtrl.strict ?? false,
    ));
  }
}, null!);

export const RtdbListBindingInstructionRenderer = /*@__PURE__*/ renderer(class RtdbListBindingInstructionRenderer implements IRenderer {
  public readonly target = itRtdbListBinding;

  /** @internal */ public readonly _service = resolve(IDatabaseService);

  public render(
    renderingCtrl: IHydratableController,
    target: object,
    instruction: RtdbListBindingInstruction,
    platform: IPlatform,
    exprParser: IExpressionParser,
    observerLocator: IObserverLocator,
  ): void {
    const ast = ensureExpression(exprParser, instruction.from, 'IsProperty');
    renderingCtrl.addBinding(new RtdbBinding(
      renderingCtrl,
      renderingCtrl.container,
      observerLocator,
      ast,
      instructionTarget(target),
      instruction.to,
      this._service.getDatabase(instruction.appName),
      'list',
      renderingCtrl.strict ?? false,
    ));
  }
}, null!);

/**
 * Binds a target property to a Realtime Database value (`mode: 'value'`) or
 * list (`mode: 'list'`, child keys injected under `'key'`). The expression is
 * dependency-tracked, so paths like `` `rooms/${roomId}/messages` ``
 * re-subscribe when `roomId` changes.
 */
export interface RtdbBinding extends IAstEvaluator, IObserverLocatorBasedConnectable, IServiceLocator { }
export class RtdbBinding implements IBinding, ISubscriber {
  static {
    connectable(RtdbBinding, null!);
    mixinAstEvaluator(RtdbBinding);
    mixingBindingLimited(RtdbBinding, () => 'updateTarget');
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

  /** @internal */ private readonly _database: ReturnType<IDatabaseService['getDatabase']>;
  /** @internal */ private readonly _mode: 'value' | 'list';
  /** @internal */ private _targetObserver!: IAccessor;
  /** @internal */ private _unsub: Unsubscribe | null = null;
  /** @internal */ private _subscribedTo: unknown = void 0;
  /** @internal */ private _version = 0;
  /** @internal */ public lastError: Error | null = null;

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
    database: ReturnType<IDatabaseService['getDatabase']>,
    mode: 'value' | 'list',
    strict: boolean,
  ) {
    this.l = locator;
    this.oL = observerLocator;
    this.ast = ast;
    this.target = target;
    this.targetProperty = prop;
    this._database = database;
    this._mode = mode;
    this.strict = strict;
  }

  public bind(scope: Scope): void {
    if (this.isBound) {
      return;
    }
    astBind(this.ast, scope, this);
    this._scope = scope;
    this._targetObserver = this.oL.getAccessor(this.target, this.targetProperty);
    this.updateTarget(astEvaluate(this.ast, scope, this, this));
    this.isBound = true;
  }

  public unbind(): void {
    if (!this.isBound) {
      return;
    }
    this.isBound = false;
    this._version++;
    this._stopListener();
    this._subscribedTo = void 0;
    this.obs.clearAll();
    astUnbind(this.ast, this._scope!, this);
    this._scope = void 0;
  }

  public handleChange(): void {
    if (!this.isBound) return;

    const obsRecord = this.obs;
    obsRecord.version++;
    const value = astEvaluate(this.ast, this._scope!, this, this);
    obsRecord.clear();

    this.updateTarget(value);
  }

  public updateTarget(value: unknown): void {
    if (value === this._subscribedTo && this._unsub != null) {
      return;
    }
    this._version++;
    this._stopListener();
    this._subscribedTo = value;
    this.lastError = null;

    const accessor = this._targetObserver;
    const target = this.target;
    const prop = this.targetProperty;
    const empty: unknown = this._mode === 'list' ? [] : null;

    if (value == null || value === '') {
      accessor.setValue(empty, target, prop);
      return;
    }

    const q: Query = typeof value === 'string' ? ref(this._database, value) : value as Query;
    this._subscribe(q, empty);
  }

  /** @internal */
  private _subscribe(q: Query, empty: unknown): void {
    const accessor = this._targetObserver;
    const target = this.target;
    const prop = this.targetProperty;
    const isList = this._mode === 'list';

    const version = this._version;
    this._unsub = onValue(q,
      snapshot => {
        if (version !== this._version) return;
        if (!isList) {
          accessor.setValue(snapshot.exists() ? snapshot.val() : empty, target, prop);
          return;
        }
        const items: unknown[] = [];
        snapshot.forEach(child => {
          const value = child.val() as unknown;
          if (value !== null && typeof value === 'object') {
            (value as Record<string, unknown>)['key'] = child.key;
          }
          items.push(value);
          return false;
        });
        accessor.setValue(items, target, prop);
      },
      error => {
        if (version !== this._version) return;
        this.lastError = error;
        accessor.setValue(empty, target, prop);
      },
    );
  }

  /** @internal */
  private _stopListener(): void {
    this._unsub?.();
    this._unsub = null;
  }
}

/** Attribute instructions receive a `Controller` as target; unwrap its view-model. */
function instructionTarget(target: object): object {
  return (target as { viewModel?: object }).viewModel ?? target;
}

function ensureExpression<TFrom>(parser: IExpressionParser, srcOrExpr: TFrom, expressionType: ExpressionType): Exclude<TFrom, string> {
  if (typeof srcOrExpr === 'string') {
    return parser.parse(srcOrExpr, expressionType) as unknown as Exclude<TFrom, string>;
  }
  return srcOrExpr as Exclude<TFrom, string>;
}
