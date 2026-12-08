import { BrowserPlatform } from '@aurelia/platform-browser';
import { setPlatform, onFixtureCreated, type IFixture } from '@aurelia/testing';
import { beforeAll, beforeEach, afterEach } from 'vitest';

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.get(key) ?? null; }
  key(index: number): string | null { return [...this.store.keys()][index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void { this.store.set(key, value); }
}

// Node 22+ ships an experimental globalThis.localStorage without clear(),
// so a predictable in-memory implementation is installed for both realms.
const storage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true });
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'localStorage', { value: storage, writable: true, configurable: true });
}

const fixtures: IFixture<object>[] = [];

beforeAll(() => {
  const platform = new BrowserPlatform(window);
  setPlatform(platform);
  BrowserPlatform.set(globalThis, platform);
  onFixtureCreated(fixture => { fixtures.push(fixture); });
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(async () => {
  for (const f of fixtures) {
    try {
      await f.stop(true);
    } catch {
      // fixture may already be stopped
    }
  }
  fixtures.length = 0;
});
