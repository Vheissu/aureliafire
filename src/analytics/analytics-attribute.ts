import { resolve } from '@aurelia/kernel';
import { CustomAttribute, INode } from '@aurelia/runtime-html';
import { IAnalyticsService } from './interfaces';

/**
 * Logs an Analytics event when a DOM event fires on the host element:
 *
 * ```html
 * <button fb-track="signup_click">Sign up</button>
 * <button firebase-analytics="value: purchase; params.bind: { plan: 'pro' }; event: click">Buy</button>
 * ```
 */
export class FirebaseAnalyticsCustomAttribute {
  public static readonly $au = {
    type: 'custom-attribute',
    name: 'firebase-analytics',
    aliases: ['fb-track'],
    defaultProperty: 'value',
    bindables: {
      value: {},
      params: {},
      event: {},
      app: {},
    },
  };

  /** The analytics event name. */
  public value!: string;
  public params?: Record<string, unknown>;
  /** DOM event to track (default `'click'`). */
  public event?: string;
  /** Named Firebase app. */
  public app?: string;

  private readonly _host = resolve(INode) as Element;
  private readonly _analytics = resolve(IAnalyticsService);
  private _listener?: EventListener;

  public attached(): void {
    const eventName = this.event ?? 'click';
    this._listener = () => {
      this._analytics.logEvent(this.value, this.params, this.app);
    };
    this._host.addEventListener(eventName, this._listener);
  }

  public detaching(): void {
    if (this._listener != null) {
      this._host.removeEventListener(this.event ?? 'click', this._listener);
      this._listener = void 0;
    }
  }
}
CustomAttribute.define({
  name: 'firebase-analytics',
  aliases: ['fb-track'],
  defaultProperty: 'value',
  bindables: {
    value: {},
    params: {},
    event: {},
    app: {},
  },
}, FirebaseAnalyticsCustomAttribute);
