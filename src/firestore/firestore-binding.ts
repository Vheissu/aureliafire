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
import {
  collection,
  doc,
  onSnapshot,
  type DocumentData,
  type DocumentReference,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';
import { IFirebaseAppRegistry } from '../core/interfaces';
import { isCollectionPath, isDocumentPath } from '../core/utilities';
import { IFirestoreService } from './interfaces';
import { mapDocSnapshot } from './firestore-service';
import { itFirestoreBinding } from '../auth/auth-binding';

export class FirestoreAttributePattern {
  public static [Symbol.metadata] = {
    [registrableMetadataKey]: /*@__PURE__*/AttributePattern.create(
      [
        { pattern: 'PART.firestore:PART', symbols: '.:' },
      ],
      FirestoreAttributePattern
    )
  };

  public 'PART.firestore:PART'(rawName: string, rawValue: string, parts: readonly string[]): AttrSyntax {
    return new AttrSyntax(rawName, rawValue, parts[0], 'firestore', parts.slice(2));
  }
}

export class FirestoreBindingCommand implements BindingCommandInstance {
  public static readonly $au: BindingCommandStaticAuDefinition = {
    type: 'binding-command',
    name: 'firestore',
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
    return new FirestoreBindingInstruction(value, target, info.attr.parts?.[0]);
  }
}

export class FirestoreBindingInstruction {
  public readonly type = itFirestoreBinding;
  public constructor(
    public from: string | IsBindingBehavior,
    public to: string,
    public appName?: string,
  ) {}
}

export const FirestoreBindingInstructionRenderer = /*@__PURE__*/ renderer(class FirestoreBindingInstructionRenderer implements IRenderer {
  public readonly target = itFirestoreBinding;

  /** @internal */ public readonly _service = resolve(IFirestoreService);
  /** @internal */ public readonly _registry = resolve(IFirebaseAppRegistry);

  public render(
    renderingCtrl: IHydratableController,
    target: object,
    instruction: FirestoreBindingInstruction,
    platform: IPlatform,
    exprParser: IExpressionParser,
    observerLocator: IObserverLocator,
  ): void {
    const ast = ensureExpression(exprParser, instruction.from, 'IsProperty');
    const appName = instruction.appName;

    renderingCtrl.addBinding(new FirestoreBinding(
      renderingCtrl,
      renderingCtrl.container,
      observerLocator,
      ast,
      instructionTarget(target),
      instruction.to,
      this._service.getFirestore(appName),
      this._registry.getAppConfig(appName).idField ?? 'id',
      renderingCtrl.strict ?? false,
    ));
  }
}, null!);

/**
 * Binds a target property to a Firestore document or collection. The
 * expression is evaluated with normal dependency tracking, so paths like
 * `` `users/${userId}` `` re-subscribe automatically when `userId` changes.
 * Strings ending in a collection path (odd segments) produce arrays;
 * document paths (even segments), `DocumentReference`s, `CollectionReference`s
 * and `Query`s are detected by shape.
 */
export interface FirestoreBinding extends IAstEvaluator, IObserverLocatorBasedConnectable, IServiceLocator { }
export class FirestoreBinding implements IBinding, ISubscriber {
  static {
    connectable(FirestoreBinding, null!);
    mixinAstEvaluator(FirestoreBinding);
    mixingBindingLimited(FirestoreBinding, () => 'updateTarget');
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

  /** @internal */ private readonly _firestore: ReturnType<IFirestoreService['getFirestore']>;
  /** @internal */ private readonly _idField: string | false;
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
    firestore: ReturnType<IFirestoreService['getFirestore']>,
    idField: string | false,
    strict: boolean,
  ) {
    this.l = locator;
    this.oL = observerLocator;
    this.ast = ast;
    this.target = target;
    this.targetProperty = prop;
    this._firestore = firestore;
    this._idField = idField;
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

    if (value == null || value === '') {
      accessor.setValue(null, target, prop);
      return;
    }

    if (typeof value === 'string') {
      if (isDocumentPath(value)) {
        this._subscribeDoc(doc(this._firestore, value));
        return;
      }
      if (isCollectionPath(value)) {
        accessor.setValue([], target, prop);
        this._subscribeCollection(collection(this._firestore, value) as Query<DocumentData>);
        return;
      }
      accessor.setValue(null, target, prop);
      return;
    }

    if (typeof value === 'object' && 'type' in value) {
      const type = (value as { type: string }).type;
      if (type === 'document') {
        this._subscribeDoc(value as DocumentReference);
        return;
      }
      if (type === 'collection' || type === 'query') {
        accessor.setValue([], target, prop);
        this._subscribeCollection(value as Query<DocumentData>);
        return;
      }
    }

    accessor.setValue(null, target, prop);
  }

  /** @internal */
  private _subscribeDoc(ref: DocumentReference): void {
    const version = this._version;
    this._unsub = onSnapshot(ref,
      snapshot => {
        if (version !== this._version) return;
        this._targetObserver.setValue(
          snapshot.exists() ? mapDocSnapshot(snapshot, this._idField) : null,
          this.target,
          this.targetProperty,
        );
      },
      error => {
        if (version !== this._version) return;
        this.lastError = error;
        this._targetObserver.setValue(null, this.target, this.targetProperty);
      },
    );
  }

  /** @internal */
  private _subscribeCollection(q: Query<DocumentData>): void {
    const version = this._version;
    this._unsub = onSnapshot(q,
      snapshot => {
        if (version !== this._version) return;
        this._targetObserver.setValue(
          snapshot.docs.map(d => mapDocSnapshot(d, this._idField)),
          this.target,
          this.targetProperty,
        );
      },
      error => {
        if (version !== this._version) return;
        this.lastError = error;
        this._targetObserver.setValue([], this.target, this.targetProperty);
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
