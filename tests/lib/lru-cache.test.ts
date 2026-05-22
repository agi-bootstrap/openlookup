import { describe, it, expect } from "bun:test";
import { LruCache } from "../../src/lib/lru-cache";

describe("LruCache", () => {
  it("returns the stored value within TTL", () => {
    let t = 1000;
    const cache = new LruCache<string, number>({ max: 10, ttlMs: 100, now: () => t });
    cache.set("a", 1);
    expect(cache.get("a")).toBe(1);
    // Advance clock, but still within TTL
    t = 1050;
    expect(cache.get("a")).toBe(1);
  });

  it("returns undefined after TTL expires", () => {
    let t = 1000;
    const cache = new LruCache<string, number>({ max: 10, ttlMs: 100, now: () => t });
    cache.set("a", 1);
    expect(cache.get("a")).toBe(1);
    // Advance past TTL boundary (TTL=100, expiresAt = now()+ttl = 1100; entry expires when t >= 1100)
    t = 1100;
    expect(cache.get("a")).toBeUndefined();
    // Once expired, the key should be removed from the underlying map
    expect(cache.size).toBe(0);
  });

  it("returns undefined for a key that was never set", () => {
    const cache = new LruCache<string, number>({ max: 10, ttlMs: 100 });
    expect(cache.get("missing")).toBeUndefined();
  });

  it("evicts the oldest entry when size exceeds max", () => {
    const cache = new LruCache<string, number>({ max: 2, ttlMs: 10_000 });
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3); // should evict "a"
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
    expect(cache.size).toBe(2);
  });

  it("LRU recency: accessing key A moves it to the end, so B becomes oldest", () => {
    const cache = new LruCache<string, number>({ max: 2, ttlMs: 10_000 });
    cache.set("a", 1);
    cache.set("b", 2);
    // Touch "a" via get — recency now A is most recent, B is oldest
    expect(cache.get("a")).toBe(1);
    cache.set("c", 3); // should evict "b" (now the oldest), not "a"
    expect(cache.get("a")).toBe(1);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("c")).toBe(3);
  });

  it("overwriting an existing key refreshes recency", () => {
    const cache = new LruCache<string, number>({ max: 2, ttlMs: 10_000 });
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("a", 11); // re-set "a" — now "b" is oldest
    cache.set("c", 3); // should evict "b"
    expect(cache.get("a")).toBe(11);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("c")).toBe(3);
  });

  it("clear() empties the cache", () => {
    const cache = new LruCache<string, number>({ max: 10, ttlMs: 10_000 });
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.size).toBe(2);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBeUndefined();
  });

  it("delete() returns true on hit and false on miss", () => {
    const cache = new LruCache<string, number>({ max: 10, ttlMs: 10_000 });
    cache.set("a", 1);
    expect(cache.delete("a")).toBe(true);
    expect(cache.delete("a")).toBe(false);
    expect(cache.delete("never")).toBe(false);
  });

  it("uses injected now() for TTL math", () => {
    let t = 0;
    const cache = new LruCache<string, string>({ max: 10, ttlMs: 50, now: () => t });
    cache.set("k", "v");
    t = 49;
    expect(cache.get("k")).toBe("v");
    t = 50;
    expect(cache.get("k")).toBeUndefined();
  });
});
