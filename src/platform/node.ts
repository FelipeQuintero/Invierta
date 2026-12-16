/**
 * Plataforma Node (Railway). Reproduce el comportamiento que tenía el proyecto
 * antes de añadir Cloudflare: variables en process.env, un pg.Pool global y Redis
 * con ioredis.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import Redis from 'ioredis';
import * as schema from '../db/schema';
import type { Database, RemoteCache } from './types';

export const name = 'node' as const;

// En `astro dev` las variables del archivo .env solo llegan a import.meta.env,
// no a process.env; por eso se usa como respaldo.
const viteEnv = import.meta.env as Record<string, string | boolean | undefined>;

export function getEnv(key: string): string | undefined {
  const value = process.env[key] ?? viteEnv[key];
  return value === undefined ? undefined : String(value);
}

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db: Database = drizzle(pool, { schema });

export function runInRequestScope<T>(fn: () => T): T {
  return fn();
}

export const supportsBackgroundTasks = true;

// ---------------------------------------------------------------------------
// Redis (Railway)
// ---------------------------------------------------------------------------
const REDIS_RETRY_COOLDOWN_MS = 60_000;

let redisClient: Redis | null = null;
let redisDisabledUntil = 0;

function getRedisUrl(): string | undefined {
  return getEnv('REDIS_URL') || getEnv('REDIS');
}

function getRedisClient(): Redis | null {
  const url = getRedisUrl();
  if (!url) return null;
  if (Date.now() < redisDisabledUntil) return null;

  if (!redisClient) {
    redisClient = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
    });

    redisClient.on('error', () => {
      redisDisabledUntil = Date.now() + REDIS_RETRY_COOLDOWN_MS;
    });
  }

  return redisClient;
}

const redisCache: RemoteCache = {
  async get(key) {
    const client = getRedisClient();
    if (!client) return null;
    try {
      return await client.get(key);
    } catch {
      redisDisabledUntil = Date.now() + REDIS_RETRY_COOLDOWN_MS;
      return null;
    }
  },
  async set(key, value, ttlSeconds) {
    const client = getRedisClient();
    if (!client) return;
    try {
      await client.set(key, value, 'EX', ttlSeconds);
    } catch {
      redisDisabledUntil = Date.now() + REDIS_RETRY_COOLDOWN_MS;
    }
  },
};

export function getRemoteCache(): RemoteCache | null {
  return getRedisUrl() ? redisCache : null;
}
