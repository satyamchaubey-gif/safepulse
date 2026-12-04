interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

// Lightweight in-memory TTL cache so repeated profile/contacts/session reads respond in <1ms
export class MemoryCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private defaultTtlMs: number;

  constructor(defaultTtlMs = 5 * 60 * 1000) {
    this.defaultTtlMs = defaultTtlMs;
  }

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }
}

export const profileCache = new MemoryCache<any>(5 * 60 * 1000);
export const contactsCache = new MemoryCache<any[]>(5 * 60 * 1000);
export const authUserCache = new MemoryCache<any>(2 * 60 * 1000);
