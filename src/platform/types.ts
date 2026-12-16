import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../db/schema';

/**
 * Contrato que cumplen las dos implementaciones de plataforma:
 * - src/platform/node.ts        → Railway (adaptador Node standalone)
 * - src/platform/cloudflare.ts  → Cloudflare Workers
 *
 * astro.config.mjs elige una u otra con el alias `#platform` según DEPLOY_TARGET,
 * así el build de Railway no incluye nada de Cloudflare y viceversa.
 */

export type Database = NodePgDatabase<typeof schema>;

/** Caché remota de segundo nivel (Redis en Railway, Workers KV en Cloudflare). */
export interface RemoteCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export interface Platform {
  readonly name: 'node' | 'cloudflare';
  /** Lee una variable de entorno o secreto en tiempo de ejecución. */
  getEnv(name: string): string | undefined;
  /** true si hay una base de datos configurada (DATABASE_URL o Hyperdrive). */
  hasDatabase(): boolean;
  /** Instancia de Drizzle (ver src/db/index.ts). */
  readonly db: Database;
  /** Ejecuta `fn` dentro del ámbito de una petición (conexiones por petición en Workers). */
  runInRequestScope<T>(fn: () => T): T;
  /** Caché remota, o null si no hay ninguna configurada. */
  getRemoteCache(): RemoteCache | null;
  /** true si el proceso vive lo suficiente para programar tareas con setTimeout/setInterval. */
  readonly supportsBackgroundTasks: boolean;
}
