interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

export interface LruCacheOptions {
  max: number;
  ttlMs: number;
  /** Override Date.now() for tests */
  now?: () => number;
}

/**
 * Tiny generic LRU + TTL cache. ~30 lines.
 * Uses Map insertion-order semantics for LRU (Map preserves insertion order;
 * delete-and-reinsert on access moves the key to the end).
 */
export class LruCache<K, V> {
  private readonly max: number;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly map = new Map<K, CacheEntry<V>>();

  constructor(opts: LruCacheOptions) {
    this.max = opts.max;
    this.ttlMs = opts.ttlMs;
    this.now = opts.now ?? Date.now;
  }

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.map.delete(key);
      return undefined;
    }
    // Refresh recency (move to end)
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expiresAt: this.now() + this.ttlMs });
    if (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}
