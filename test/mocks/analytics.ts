/**
 * Offline `firebase/analytics` replacement for
 * `vi.mock('firebase/analytics', () => import('./mocks/analytics'))`.
 */
import { vi } from 'vitest';

const __analyticsByApp = new Map<object, object>();
/** Make `getAnalytics` throw on next call(s) to exercise the SSR-fallback path. */
export let __getAnalyticsThrows = false;

export const getAnalytics = vi.fn((app: object) => {
  if (__getAnalyticsThrows) {
    throw new Error('Analytics not supported in this environment');
  }
  let analytics = __analyticsByApp.get(app);
  if (analytics == null) {
    analytics = { app, __type: 'analytics' };
    __analyticsByApp.set(app, analytics);
  }
  return analytics;
});

export function __setGetAnalyticsThrows(value: boolean): void {
  __getAnalyticsThrows = value;
}

export const isSupported = vi.fn(async () => true);
export const logEvent = vi.fn((_analytics: object, _event: string, _params?: Record<string, unknown>) => undefined);
export const setUserId = vi.fn((_analytics: object, _id: string | null) => undefined);
export const setUserProperties = vi.fn((_analytics: object, _properties: Record<string, unknown>) => undefined);
export const setCurrentScreen = vi.fn();
export const setConsent = vi.fn();

const __mocked = [getAnalytics, isSupported, logEvent, setUserId, setUserProperties, setCurrentScreen, setConsent];

export function __reset(): void {
  __analyticsByApp.clear();
  __getAnalyticsThrows = false;
  for (const fn of __mocked) {
    fn.mockClear();
  }
}
