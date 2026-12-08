import { type IContainer, Registration } from '@aurelia/kernel';
import { type IBinding, type IHydratedComponentController, ILifecycleHooks, LifecycleHooks } from '@aurelia/runtime-html';
import { attachComponentDependencies } from './utilities';

export type PropertyBindingFactory = (vm: object, key: PropertyKey, container: IContainer) => IBinding;

/**
 * Shared field/setter decorator factory. Each decorator produces a binding
 * that is attached to both custom elements (via `hydrating`) and custom
 * attributes (via `created`), so `bind()`/`unbind()` lifecycle management is
 * automatic for every component shape.
 */
export function createPropertyBindingDecorator(createBinding: PropertyBindingFactory) {
  return function (target: unknown, context: DecoratorContext): void {
    if (!((target === void 0 && context.kind === 'field') || (typeof target === 'function' && context.kind === 'setter'))) {
      throw new Error(`This decorator can only be used on a field or setter (target: ${target === void 0 ? 'undefined' : typeof target}, kind: ${context.kind}).`);
    }
    attachComponentDependencies(context.metadata, [
      new PropertyHydratingHook(createBinding, context.name),
      new PropertyCreatedHook(createBinding, context.name),
    ]);
  };
}

class PropertyHydratingHook {
  public constructor(
    private readonly _createBinding: PropertyBindingFactory,
    private readonly _key: PropertyKey,
  ) {}

  public register(c: IContainer): void {
    Registration.instance(ILifecycleHooks, this).register(c);
  }

  public hydrating(vm: object, controller: IHydratedComponentController): void {
    if (controller.vmKind !== 'customElement') return;
    controller.addBinding(this._createBinding(vm, this._key, controller.container));
  }
}
LifecycleHooks.define({}, PropertyHydratingHook);

class PropertyCreatedHook {
  public constructor(
    private readonly _createBinding: PropertyBindingFactory,
    private readonly _key: PropertyKey,
  ) {}

  public register(c: IContainer): void {
    Registration.instance(ILifecycleHooks, this).register(c);
  }

  public created(vm: object, controller: IHydratedComponentController): void {
    if (controller.vmKind !== 'customAttribute') return;
    controller.addBinding(this._createBinding(vm, this._key, controller.container));
  }
}
LifecycleHooks.define({}, PropertyCreatedHook);
