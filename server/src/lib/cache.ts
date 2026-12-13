interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

// Lightweight in-memory TTL cache so repeated reads respond in <1ms without hitting Supabase
export class MemoryCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private defaultTtlMs: number;

  constructor(defaultTtlMs = 30 * 60 * 1000) {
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

export const profileCache = new MemoryCache<any>(30 * 60 * 1000);
export const contactsCache = new MemoryCache<any[]>(30 * 60 * 1000);
export const checkinsCache = new MemoryCache<any[]>(30 * 60 * 1000);
export const historyCache = new MemoryCache<any[]>(30 * 60 * 1000);
export const activeEmergencyCache = new MemoryCache<{ active: any }>(15 * 60 * 1000);
export const publicProfileCache = new MemoryCache<any>(30 * 60 * 1000);
export const policeCache = new MemoryCache<any>(60 * 60 * 1000);
export const authUserCache = new MemoryCache<any>(15 * 60 * 1000);
