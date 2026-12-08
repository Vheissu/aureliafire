import { resolve } from '@aurelia/kernel';
import {
  getAnalytics,
  logEvent,
  setUserId,
  setUserProperties,
  type Analytics,
} from 'firebase/analytics';
import { IFirebaseAppRegistry, type IFirebaseAppConfig } from '../core/interfaces';
import { isBrowser } from '../core/utilities';
import type { IAnalyticsService } from './interfaces';

/**
 * Analytics is browser-only; `null` is returned (not thrown) when SSR-ing or
 * when the SDK declines to initialize for the app.
 * @internal
 */
export function resolveAnalyticsForApp(registry: IFirebaseAppRegistry, appName?: string): Analytics | null {
  return registry.getService<Analytics | null>('analytics', appName, (app, config: IFirebaseAppConfig) => {
    if (!isBrowser()) {
      return null;
    }
    try {
      return config.analytics?.(app) ?? getAnalytics(app);
    } catch {
      return null;
    }
  });
}

export class AnalyticsService implements IAnalyticsService {
  public constructor(
    private readonly _registry: IFirebaseAppRegistry = resolve(IFirebaseAppRegistry),
  ) {}

  public getAnalytics(appName?: string): Analytics | null {
    return resolveAnalyticsForApp(this._registry, appName);
  }

  public logEvent(eventName: string, eventParams?: Record<string, unknown>, appName?: string): void {
    const analytics = this.getAnalytics(appName);
    if (analytics != null) {
      logEvent(analytics, eventName, eventParams);
    }
  }

  public setUserId(id: string | null, appName?: string): void {
    const analytics = this.getAnalytics(appName);
    if (analytics != null) {
      setUserId(analytics, id);
    }
  }

  public setUserProperties(properties: Record<string, unknown>, appName?: string): void {
    const analytics = this.getAnalytics(appName);
    if (analytics != null) {
      setUserProperties(analytics, properties);
    }
  }

  public trackPageView(pagePath: string, pageTitle?: string, appName?: string): void {
    this.logEvent('page_view', {
      page_path: pagePath,
      page_title: pageTitle,
      page_location: typeof window !== 'undefined' ? window.location.href : undefined,
    }, appName);
  }
}
