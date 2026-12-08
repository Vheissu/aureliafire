export {
  authGuard,
  firebaseAuthGuard,
  requireAuth,
  requireGuest,
  requireClaim,
  redirectUnauthorizedTo,
  redirectLoggedInTo,
  emailVerified,
  hasCustomClaim,
  customClaims,
  type AuthPipe,
  type AuthPipeResult,
  type IAuthGuardContext,
} from './router/auth-guard';
export { FirebaseRouterAnalytics, type IRouterAnalyticsOptions } from './router/analytics-tracking';
