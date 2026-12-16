import { getRemoteCache } from '#platform';
import { getEnv } from './env';

type CacheValue = string;

interface MemoryEntry {
  value: CacheValue;
  expiresAt: number;
}

interface CacheEnvelope<T> {
  __cacheEnvelope: 1;
  value: T;
  freshUntil: number;
}

export interface CacheReadResult<T> {
  value: T;
  isStale: boolean;
  freshUntil: number;
}

// Prefijo de las claves en la caché remota (Redis en Railway, KV en Cloudflare).
const REDIS_PREFIX = getEnv('REDIS_CACHE_PREFIX') || 'invierta';
const DEFAULT_TTL_SECONDS = 300;
const DEFAULT_STALE_TTL_SECONDS = 900;

const memoryCache = new Map<string, MemoryEntry>();

function now(): number {
  return Date.now();
}

function memoryGet(key: string): CacheValue | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

function memorySet(key: string, value: CacheValue, ttlSeconds: number): void {
  const ttl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? ttlSeconds : DEFAULT_TTL_SECONDS;
  memoryCache.set(key, {
    value,
    expiresAt: now() + ttl * 1000,
  });
}

function getRedisKey(key: string): string {
  return `${REDIS_PREFIX}:${key}`;
}

function normalizeTtl(ttlSeconds: number, fallback: number): number {
  return Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? ttlSeconds : fallback;
}

function decodeCachePayload<T>(serialized: string): CacheEnvelope<T> | null {
  try {
    const parsed = JSON.parse(serialized);
    if (
      parsed &&
      typeof parsed === 'object' &&
      '__cacheEnvelope' in parsed &&
      parsed.__cacheEnvelope === 1 &&
      'freshUntil' in parsed &&
      typeof parsed.freshUntil === 'number' &&
      'value' in parsed
    ) {
      return parsed as CacheEnvelope<T>;
    }

    // Backward compatibility with legacy payloads.
    return {
      __cacheEnvelope: 1,
      value: parsed as T,
      freshUntil: Number.MAX_SAFE_INTEGER,
    };
  } catch {
    return null;
  }
}

async function readSerializedCache(key: string): Promise<CacheValue | null> {
  const fromMemory = memoryGet(key);
  if (fromMemory) {
    return fromMemory;
  }

  const remote = getRemoteCache();
  if (!remote) return null;

  const value = await remote.get(getRedisKey(key));
  if (!value) return null;
  // Keep a short L1 copy to reduce Redis roundtrips on hot keys.
  memorySet(key, value, 30);
  return value;
}

export async function readCacheEntry<T>(key: string): Promise<CacheReadResult<T> | null> {
  const serialized = await readSerializedCache(key);
  if (!serialized) return null;

  const envelope = decodeCachePayload<T>(serialized);
  if (!envelope) return null;

  return {
    value: envelope.value,
    isStale: envelope.freshUntil <= now(),
    freshUntil: envelope.freshUntil,
  };
}

export async function readCache<T>(key: string): Promise<T | null> {
  const entry = await readCacheEntry<T>(key);
  if (!entry || entry.isStale) return null;
  return entry.value;
}

export async function writeCache<T>(
  key: string,
  value: T,
  ttlSeconds: number,
  staleTtlSeconds: number = DEFAULT_STALE_TTL_SECONDS
): Promise<void> {
  const freshTtl = normalizeTtl(ttlSeconds, DEFAULT_TTL_SECONDS);
  const staleTtl = Math.max(0, normalizeTtl(staleTtlSeconds, DEFAULT_STALE_TTL_SECONDS));
  const storageTtl = freshTtl + staleTtl;

  const envelope: CacheEnvelope<T> = {
    __cacheEnvelope: 1,
    value,
    freshUntil: now() + freshTtl * 1000,
  };

  const serialized = JSON.stringify(envelope);
  memorySet(key, serialized, Math.max(30, storageTtl));

  const remote = getRemoteCache();
  if (!remote) return;

  await remote.set(getRedisKey(key), serialized, storageTtl);
}
