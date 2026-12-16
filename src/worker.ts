/**
 * Punto de entrada del Worker de Cloudflare (solo se usa con DEPLOY_TARGET=cloudflare).
 *
 * - fetch: el manejador estándar de @astrojs/cloudflare.
 * - scheduled: Cron Trigger que reemplaza la sincronización diaria SIMI → PostgreSQL
 *   que en Railway se programa con setInterval (ver src/lib/simi.ts). Llama al
 *   endpoint /api/sync/simi a través del propio Worker, así usa el mismo código,
 *   el mismo middleware y el mismo token que la sincronización manual.
 */
import astro from '@astrojs/cloudflare/entrypoints/server';

type AstroFetch = typeof astro.fetch;
type WorkerEnv = Parameters<AstroFetch>[1] & { SIMI_SYNC_TOKEN?: string };
type WorkerContext = Parameters<AstroFetch>[2];

async function runScheduledSync(env: WorkerEnv, ctx: WorkerContext): Promise<void> {
  const headers = new Headers();
  if (env.SIMI_SYNC_TOKEN) headers.set('x-sync-token', env.SIMI_SYNC_TOKEN);

  const request = new Request('https://invierta.internal/api/sync/simi', {
    method: 'POST',
    headers,
  });

  const response = await astro.fetch(request, env, ctx);
  const body = await response.text();
  if (!response.ok) {
    console.error(`[SIMI][CRON] Sync failed (${response.status}): ${body}`);
    return;
  }
  console.log(`[SIMI][CRON] Sync done: ${body}`);
}

export default {
  fetch: astro.fetch,
  async scheduled(_controller: unknown, env: WorkerEnv, ctx: WorkerContext) {
    ctx.waitUntil(runScheduledSync(env, ctx));
  },
};
