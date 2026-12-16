import { bindings, defineConfig, triggers } from "cf/config";

/**
 * Configuración del Worker "invierta" en Cloudflare.
 *
 * Generado con `npx cf migrate` (cf 1.1.0) a partir de wrangler.jsonc y completado
 * a mano. @astrojs/cloudflare 15 solo lee este archivo; wrangler.jsonc se conserva
 * para que `wrangler` no intente autoconfigurar el proyecto.
 *
 * Solo se usa cuando el build se hace con DEPLOY_TARGET=cloudflare (ver astro.config.mjs).
 *
 * Secretos que se configuran en el panel (Settings → Variables and Secrets), no aquí:
 * DATABASE_URL (solo si no hay Hyperdrive), SIMI_API_KEY, SIMI_SYNC_TOKEN, ADMIN_TOKEN,
 * GHL_WEBHOOK_* y el resto de variables de .env.example.
 */

// ID de la configuración de Hyperdrive. Se pasa como variable de build en Workers
// Builds (HYPERDRIVE_ID). Sin ella no se declara el binding y la app se conecta
// directamente con el secreto DATABASE_URL.
const hyperdriveId = process.env.HYPERDRIVE_ID?.trim();

export default defineConfig({
	worker: {
		name: "invierta",
		compatibilityDate: "2026-12-10",
		compatibilityFlags: [
			"nodejs_compat",
		],
		observability: {
			enabled: true,
		},
		// Manejador de Astro + Cron Trigger para la sincronización diaria con SIMI.
		entrypoint: "./src/worker.ts",
		// Las páginas prerenderizadas (/publica, /servicios...) se sirven sin barra
		// final, como en Railway y en sitemap.xml (por defecto Workers redirige a /publica/).
		assets: {
			htmlHandling: "drop-trailing-slash",
		},
		env: {
			// PostgreSQL vía Hyperdrive (opcional, recomendado).
			HYPERDRIVE: hyperdriveId
				? bindings.hyperdrive({
					id: hyperdriveId,
					// Solo para desarrollo local y para el prerender del build (que no
					// consulta la base). En producción se usa la configuración de Hyperdrive.
					dev: {
						connectionString:
							process.env.HYPERDRIVE_LOCAL_CONNECTION_STRING ||
							"postgres://postgres:postgres@127.0.0.1:5432/invierta",
					},
				})
				: undefined,
			// Sesiones de Astro (reemplaza el almacenamiento en archivos del adaptador Node).
			// Namespace KV existente "invierta-session".
			SESSION: bindings.kv({ id: "8430985108944f17a367a929336dc161" }),
			// Caché de propiedades (reemplaza Redis en Workers).
			// Namespace KV existente "invierta-cache".
			CACHE: bindings.kv({ id: "e3accc3c767b491691f81a55b5ba33da" }),
		},
		triggers: [
			// 08:00 UTC = 03:00 en Colombia.
			triggers.scheduled({ schedule: "0 8 * * *" }),
		],
	},
});
