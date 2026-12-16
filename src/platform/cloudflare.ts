/**
 * Plataforma Cloudflare Workers.
 *
 * - Variables y secretos: se leen del `env` del Worker en tiempo de ejecución
 *   (no se incrustan en el build).
 * - PostgreSQL: por Hyperdrive (binding HYPERDRIVE) si está configurado; si no,
 *   conexión directa con DATABASE_URL. En Workers una conexión TCP no se puede
 *   reutilizar entre peticiones, así que se crea un pool por petición.
 * - Caché remota: Workers KV (binding CACHE). ioredis no se usa aquí.
 */
import { env as workerEnv } from 'cloudflare:workers';
import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../db/schema';
import type { Database, RemoteCache } from './types';

interface HyperdriveBinding {
  connectionString: string;
}

interface KVNamespaceBinding {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

const bindings = workerEnv as unknown as Record<string, unknown>;

export const name = 'cloudflare' as const;

export function getEnv(key: string): string | undefined {
  const value = bindings[key];
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

function getHyperdrive(): HyperdriveBinding | undefined {
  const binding = bindings.HYPERDRIVE as HyperdriveBinding | undefined;
  return binding && typeof binding.connectionString === 'string' ? binding : undefined;
}

function getConnectionString(): string | undefined {
  return getHyperdrive()?.connectionString ?? getEnv('DATABASE_URL');
}

export function hasDatabase(): boolean {
  return Boolean(getConnectionString());
}

// ---------------------------------------------------------------------------
// PostgreSQL por petición
// ---------------------------------------------------------------------------
interface RequestScope {
  db?: Database;
}

const requestScope = new AsyncLocalStorage<RequestScope>();

function createDatabase(options: pg.PoolConfig = {}): Database {
  const pool = new pg.Pool({
    connectionString: getConnectionString(),
    // Workers permite pocas conexiones simultáneas por petición.
    max: 5,
    idleTimeoutMillis: 5_000,
    ...options,
  });
  return drizzle(pool, { schema });
}

function currentDatabase(): Database {
  const scope = requestScope.getStore();
  if (scope) {
    scope.db ??= createDatabase();
    return scope.db;
  }
  // Fuera de una petición (no debería ocurrir): conexión de un solo uso para
  // no dejar sockets compartidos entre peticiones.
  return createDatabase({ max: 1, maxUses: 1 });
}

/**
 * `db` mantiene la misma interfaz que en Node, pero cada acceso se resuelve
 * contra la instancia de Drizzle de la petición en curso.
 */
export const db: Database = new Proxy({} as Database, {
  get(_target, property) {
    const instance = currentDatabase();
    const value = Reflect.get(instance, property, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export function runInRequestScope<T>(fn: () => T): T {
  return requestScope.run({}, fn);
}

// En Workers no hay proceso persistente: las tareas periódicas se hacen con
// Cron Triggers (ver src/worker.ts).
export const supportsBackgroundTasks = false;

// ---------------------------------------------------------------------------
// Workers KV como caché remota
// ---------------------------------------------------------------------------
// KV no acepta expiraciones menores a 60 segundos.
const KV_MIN_TTL_SECONDS = 60;

function getCacheNamespace(): KVNamespaceBinding | undefined {
  const binding = bindings.CACHE as KVNamespaceBinding | undefined;
  return binding && typeof binding.get === 'function' ? binding : undefined;
}

const kvCache: RemoteCache = {
  async get(key) {
    try {
      return (await getCacheNamespace()?.get(key)) ?? null;
    } catch {
      return null;
    }
  },
  async set(key, value, ttlSeconds) {
    try {
      await getCacheNamespace()?.put(key, value, {
        expirationTtl: Math.max(KV_MIN_TTL_SECONDS, Math.ceil(ttlSeconds)),
      });
    } catch {
      // La caché es opcional: si KV falla se sigue con la caché en memoria.
    }
  },
};

export function getRemoteCache(): RemoteCache | null {
  return getCacheNamespace() ? kvCache : null;
}
