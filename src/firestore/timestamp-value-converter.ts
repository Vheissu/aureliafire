import { ValueConverter } from '@aurelia/runtime-html';

export type TimestampFormat = 'locale' | 'date' | 'time' | 'iso' | 'relative' | 'date-object';

type TimestampLike = { toDate(): Date } | { seconds: number; nanoseconds?: number };

/**
 * `| timestamp` value converter. Accepts Firestore `Timestamp`s (duck-typed),
 * `Date`s, epoch numbers and ISO strings.
 *
 * `${doc.createdAt | timestamp}`            -> locale string
 * `${doc.createdAt | timestamp:'iso'}`      -> ISO string
 * `${doc.createdAt | timestamp:'relative'}` -> "3 hours ago"
 * `${doc.createdAt | timestamp:'date-object'}` -> Date (for further binding)
 */
export class TimestampValueConverter {
  public toView(
    value: unknown,
    format: TimestampFormat = 'locale',
    locale?: string,
  ): string | Date | '' {
    if (value == null) {
      return '';
    }
    const date = toDate(value);
    if (date == null || isNaN(date.getTime())) {
      return '';
    }

    switch (format) {
      case 'date-object':
        return date;
      case 'iso':
        return date.toISOString();
      case 'date':
        return date.toLocaleDateString(locale);
      case 'time':
        return date.toLocaleTimeString(locale);
      case 'relative':
        return relativeTime(date, locale);
      case 'locale':
      default:
        return date.toLocaleString(locale);
    }
  }
}
ValueConverter.define('timestamp', TimestampValueConverter);

function toDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'number') {
    return new Date(value);
  }
  if (typeof value === 'string') {
    const date = new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'object' && value !== null) {
    const candidate = value as TimestampLike;
    if (typeof (candidate as { toDate?: unknown }).toDate === 'function') {
      return (candidate as { toDate(): Date }).toDate();
    }
    if (typeof (candidate as { seconds?: unknown }).seconds === 'number') {
      const seconds = (candidate as { seconds: number; nanoseconds?: number }).seconds;
      const nanos = (candidate as { seconds: number; nanoseconds?: number }).nanoseconds ?? 0;
      return new Date(seconds * 1000 + nanos / 1_000_000);
    }
  }
  return null;
}

function relativeTime(date: Date, locale?: string): string {
  const diffMs = date.getTime() - Date.now();
  const absSeconds = Math.abs(diffMs) / 1000;

  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 60 * 60 * 24 * 365],
    ['month', 60 * 60 * 24 * 30],
    ['day', 60 * 60 * 24],
    ['hour', 60 * 60],
    ['minute', 60],
    ['second', 1],
  ];
  let unit: Intl.RelativeTimeFormatUnit = 'second';
  let divisor = 1;
  for (const [name, seconds] of units) {
    if (absSeconds >= seconds) {
      unit = name;
      divisor = seconds;
      break;
    }
  }
  const amount = Math.trunc(diffMs / 1000 / divisor);

  if (typeof Intl.RelativeTimeFormat === 'function') {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(amount, unit);
  }
  const abs = Math.abs(amount);
  return amount <= 0 ? `${abs} ${unit}${abs === 1 ? '' : 's'} ago` : `in ${abs} ${unit}${abs === 1 ? '' : 's'}`;
}
