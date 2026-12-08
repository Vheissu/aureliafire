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
import { getDownloadURL, ref, type StorageReference } from 'firebase/storage';
import { itStorageBinding } from '../auth/auth-binding';
import { IStorageService } from './interfaces';

export class StorageAttributePattern {
  public static [Symbol.metadata] = {
    [registrableMetadataKey]: /*@__PURE__*/AttributePattern.create(
      [
        { pattern: 'PART.storage:PART', symbols: '.:' },
      ],
      StorageAttributePattern
    )
  };

  public 'PART.storage:PART'(rawName: string, rawValue: string, parts: readonly string[]): AttrSyntax {
    return new AttrSyntax(rawName, rawValue, parts[0], 'storage', parts.slice(2));
  }
}

export class StorageBindingCommand implements BindingCommandInstance {
  public static readonly $au: BindingCommandStaticAuDefinition = {
    type: 'binding-command',
    name: 'storage',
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
    return new StorageBindingInstruction(value, target, info.attr.parts?.[0]);
  }
}

export class StorageBindingInstruction {
  public readonly type = itStorageBinding;
  public constructor(
    public from: string | IsBindingBehavior,
    public to: string,
    public appName?: string,
  ) {}
}

export const StorageBindingInstructionRenderer = /*@__PURE__*/ renderer(class StorageBindingInstructionRenderer implements IRenderer {
  public readonly target = itStorageBinding;

  /** @internal */ public readonly _service = resolve(IStorageService);

  public render(
    renderingCtrl: IHydratableController,
    target: object,
    instruction: StorageBindingInstruction,
    platform: IPlatform,
    exprParser: IExpressionParser,
    observerLocator: IObserverLocator,
  ): void {
    const ast = ensureExpression(exprParser, instruction.from, 'IsProperty');
    renderingCtrl.addBinding(new StorageBinding(
      renderingCtrl,
      renderingCtrl.container,
      observerLocator,
      ast,
      instructionTarget(target),
      instruction.to,
      this._service.getStorage(instruction.appName),
      renderingCtrl.strict ?? false,
    ));
  }
}, null!);

/**
 * Binds a target property (e.g. `img.src`, `a.href`) to a Cloud Storage
 * download URL. The expression — a path string or `StorageReference` — is
 * dependency-tracked; out-of-order promise resolutions are ignored via a
 * version counter, and empty paths clear the target.
 */
export interface StorageBinding extends IAstEvaluator, IObserverLocatorBasedConnectable, IServiceLocator { }
export class StorageBinding implements IBinding, ISubscriber {
  static {
    connectable(StorageBinding, null!);
    mixinAstEvaluator(StorageBinding);
    mixingBindingLimited(StorageBinding, () => 'updateTarget');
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

  /** @internal */ private readonly _storage: ReturnType<IStorageService['getStorage']>;
  /** @internal */ private _targetObserver!: IAccessor;
  /** @internal */ private _version = 0;
  /** @internal */ private _resolvedFor: unknown = void 0;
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
    storage: ReturnType<IStorageService['getStorage']>,
    strict: boolean,
  ) {
    this.l = locator;
    this.oL = observerLocator;
    this.ast = ast;
    this.target = target;
    this.targetProperty = prop;
    this._storage = storage;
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
    this._resolvedFor = void 0;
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
    if (value != null && value !== '' && value === this._resolvedFor) {
      return;
    }
    const version = ++this._version;
    this.lastError = null;
    this._resolvedFor = value;

    const accessor = this._targetObserver;
    const target = this.target;
    const prop = this.targetProperty;

    if (value == null || value === '') {
      accessor.setValue(null, target, prop);
      return;
    }

    const storageRef = typeof value === 'string'
      ? ref(this._storage, value)
      : value as StorageReference;

    void getDownloadURL(storageRef).then(
      url => {
        if (!this.isBound || version !== this._version) return;
        accessor.setValue(url, target, prop);
      },
      (error: Error) => {
        if (!this.isBound || version !== this._version) return;
        this.lastError = error;
        accessor.setValue(null, target, prop);
      },
    );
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
