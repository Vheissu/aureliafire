export {
  IFirebaseAuth,
  IAuthService,
  type IAuthState,
} from './auth/interfaces';
export { AuthService, resolveAuthForApp } from './auth/auth-service';
export { authUser, type IAuthUserDecoratorOptions } from './auth/auth-decorator';
export {
  AuthAttributePattern,
  AuthBindingCommand,
  AuthBindingInstruction,
  AuthBindingInstructionRenderer,
  AuthBinding,
  AuthBindingBehavior,
  itAuthBinding,
  itFirestoreBinding,
  itRtdbBinding,
  itRtdbListBinding,
  itStorageBinding,
} from './auth/auth-binding';
