import { IContainer, optional, type IRegistry } from '@aurelia/kernel';
import { AppTask } from '@aurelia/runtime-html';
import { IRouter, IRouterEvents, type IUrlParser, type NavigationEndEvent } from '@aurelia/router';
import { IAnalyticsService } from '../analytics/interfaces';
import { IFirebaseAppRegistry } from '../core/interfaces';

export interface IRouterAnalyticsOptions {
  /** Named Firebase app. */
  app?: string;
  /**
   * Maps a navigation event to the tracked page. Return `null` to skip
   * tracking that navigation.
   */
  mapEvent?: (event: NavigationEndEvent) => { pagePath: string; pageTitle?: string } | null;
}

/**
 * Registers an `au:router:navigation-end` subscriber that forwards page views
 * to Firebase Analytics. Register it via `aurelia.register(FirebaseRouterAnalytics)`
 * (or `FirebaseRouterAnalytics.configure({...})`) alongside `RouterConfiguration`.
 * No-ops when `@aurelia/router` isn't registered in the container.
 */
export const FirebaseRouterAnalytics = {
  register(container: IContainer): void {
    container.register(createRouterAnalyticsTask());
  },
  configure(options?: IRouterAnalyticsOptions): IRegistry {
    const task = createRouterAnalyticsTask(options);
    return {
      register(container: IContainer): void {
        container.register(task);
      },
    };
  },
};

function createRouterAnalyticsTask(options?: IRouterAnalyticsOptions): IRegistry {
  return AppTask.activated(IContainer, (container: IContainer) => {
    const events = container.get(optional(IRouterEvents));
    if (events == null) {
      return;
    }
    const analytics = container.get(IAnalyticsService);
    const registry = container.get(IFirebaseAppRegistry);
    const router = container.get(optional(IRouter)) ?? null;

    const sub = events.subscribe('au:router:navigation-end', event => {
      const mapped = options?.mapEvent?.(event);
      if (options?.mapEvent != null && mapped == null) {
        return;
      }
      const pagePath = mapped?.pagePath ?? extractPath(event, router);
      const pageTitle = mapped?.pageTitle ?? (typeof document !== 'undefined' ? document.title : undefined);
      analytics.trackPageView(pagePath, pageTitle, options?.app);
    });
    registry.trackDisposable(sub);
  });
}

function extractPath(event: NavigationEndEvent, router: IRouter | null): string {
  try {
    const parser = (router as unknown as { options?: { _urlParser?: IUrlParser } } | null)?.options?._urlParser;
    if (parser != null) {
      const url = event.finalInstructions.toUrl(true, parser, true);
      if (url !== '') {
        return url;
      }
    }
  } catch {
    // fall back to the location below
  }
  return typeof window !== 'undefined' ? window.location.pathname : '/';
}
