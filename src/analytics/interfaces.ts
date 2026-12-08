import { DI } from '@aurelia/kernel';
import type { Analytics } from 'firebase/analytics';

/**
 * May resolve to `null` when Analytics is unsupported (SSR, unsupported
 * platform). Use `IAnalyticsService.getAnalytics()` for a typed `| null`.
 */
export const IFirebaseAnalytics = /*@__PURE__*/DI.createInterface<Analytics>('IFirebaseAnalytics');

export const IAnalyticsService = /*@__PURE__*/DI.createInterface<IAnalyticsService>('IAnalyticsService');
export interface IAnalyticsService {
  /** `null` when not in a browser or Analytics is unavailable. */
  getAnalytics(appName?: string): Analytics | null;
  logEvent(eventName: string, eventParams?: Record<string, unknown>, appName?: string): void;
  setUserId(id: string | null, appName?: string): void;
  setUserProperties(properties: Record<string, unknown>, appName?: string): void;
  trackPageView(pagePath: string, pageTitle?: string, appName?: string): void;
}
