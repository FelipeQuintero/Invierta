# Portal Invierta Inmobiliaria

Portal web de Invierta Inmobiliaria: listado de propiedades en venta y arriendo, proyectos sobre planos, páginas de servicios y formularios de contacto que alimentan el CRM.

Producción: **https://www.invierta.com.co**

---

## Stack

| Capa | Tecnología |
|---|---|
| Framework | Astro 7 (SSR con adaptador Node o Cloudflare) |
| Islas interactivas | React 19 |
| Estilos | Tailwind CSS 4 |
| Base de datos | PostgreSQL 17 + Drizzle ORM |
| Caché | Redis |
| Mapas | Leaflet + OpenStreetMap |
| Street View | Google Maps Embed API |
| Hosting | Railway y Cloudflare Workers |

## Cómo funciona

1. **Inventario:** las propiedades vienen de la API de SIMI, que es de solo lectura. Al arrancar el servidor se hace una sincronización completa hacia PostgreSQL y luego se repite cada 24 horas. Las consultas del sitio se resuelven contra PostgreSQL, con Redis como caché de segundo nivel, así que la web no depende de la latencia de SIMI.
2. **Proyectos sobre planos:** se cargan a mano desde el panel `/admin/projects`, protegido por token.
3. **Formularios:** cada formulario envía un `solicitud_type`. La API `/api/webhook/lead-intake` guarda el lead en PostgreSQL y lo reenvía al webhook de GoHighLevel que corresponde a ese tipo. Si un tipo no tiene webhook configurado, el lead igual queda guardado y se registra el evento `ghl_forward_skipped`.

## Desarrollo local

```bash
npm install
cp .env.example .env    # completar los valores
npm run dev             # http://localhost:4321
```

Otros comandos:

```bash
npm run build      # build de producción
npm run start      # servir el build (node ./dist/server/entry.mjs)
npx astro check    # verificar tipos
```

## Variables de entorno

Están documentadas en [`.env.example`](./.env.example). Las imprescindibles:

| Variable | Para qué sirve |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL |
| `REDIS_URL` | Conexión a Redis (caché) |
| `SIMI_API_URL`, `SIMI_API_KEY`, `SIMI_INMOBILIARIA_ID` | Acceso a la API de SIMI |
| `SIMI_SYNC_TOKEN` | Protege el endpoint de sincronización manual |
| `ADMIN_TOKEN` | Acceso al panel `/admin` |
| `GHL_WEBHOOK_*` | Un webhook de GoHighLevel por tipo de solicitud |
| `PUBLIC_GOOGLE_MAPS_API_KEY` | Street View en el detalle de propiedad |
| `WHATSAPP_NUMBER`, `SITE_URL`, `SITE_NAME` | Datos del sitio |

Las variables con prefijo `PUBLIC_` quedan incluidas en el HTML que ve el navegador, así que deben estar restringidas por dominio en su proveedor.

## Base de datos

Las migraciones están en [`drizzle/`](./drizzle) y el esquema en [`src/db/schema.ts`](./src/db/schema.ts).

```bash
npx drizzle-kit generate   # generar una migración nueva
npx drizzle-kit migrate    # aplicarla
```

Tablas principales: `contacts` y `lead_cases` (leads del sitio), `simi_properties` (caché del inventario), `projects` y `project_typologies` (proyectos cargados a mano), `audit_events` (trazabilidad).

## Estructura

```
src/
├── components/     # Componentes Astro y React
├── db/             # Esquema y conexión Drizzle
├── layouts/        # Layout base
├── lib/            # Cliente SIMI, caché, utilidades, configuración del sitio
├── pages/          # Páginas y rutas de API
└── styles/         # Estilos globales
content/servicios/  # Contenido de las páginas de servicios (Markdown)
drizzle/            # Migraciones SQL
public/             # Imágenes y estáticos
```

La configuración del sitio (nombre, teléfono, redes, correo) está centralizada en [`src/lib/constants.ts`](./src/lib/constants.ts).

## Despliegue

El mismo código se despliega en dos sitios. El adaptador se elige en el build con la variable `DEPLOY_TARGET` (ver [`astro.config.mjs`](./astro.config.mjs)).

### Railway (Node)

Railway despliega automáticamente cada push a `main`. El build es `npm run build` y el arranque `npm run start`; Railway asigna el puerto por la variable `PORT`. Sin `DEPLOY_TARGET` se usa `@astrojs/node` en modo standalone.

### Cloudflare Workers (Worker `invierta`)

Con `DEPLOY_TARGET=cloudflare` se usa `@astrojs/cloudflare`. En Workers Builds se detecta solo con la variable `WORKERS_CI`, que define Cloudflare. La configuración del Worker está en [`cloudflare.config.ts`](./cloudflare.config.ts); [`wrangler.jsonc`](./wrangler.jsonc) existe para que Wrangler no se autoconfigure y para probar en local.

| Workers Builds | Valor |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx cf deploy --prebuilt` |
| Variables de build | `HYPERDRIVE_ID` (opcional), `SITE_URL`, `SITE_NAME`, `WHATSAPP_NUMBER`, `PUBLIC_GOOGLE_MAPS_API_KEY` |

`@astrojs/cloudflare` 15 genera la salida en `.cloudflare/output` (formato de la CLI `cf`). `wrangler deploy` se niega a desplegar esa salida, por eso el deploy se hace con `cf deploy --prebuilt`.

Diferencias con Railway, resueltas en [`src/platform/`](./src/platform):

- **Variables y secretos:** se leen en tiempo de ejecución con `getEnv()` ([`src/lib/env.ts`](./src/lib/env.ts)), no con `import.meta.env`, porque Astro incrusta en el build los valores de `import.meta.env`. Solo los datos públicos del sitio (`SITE_URL`, `SITE_NAME`, `WHATSAPP_NUMBER`, `PUBLIC_GOOGLE_MAPS_API_KEY`) siguen saliendo del build.
- **PostgreSQL:** por Hyperdrive (binding `HYPERDRIVE`) o, si no hay, directo con `DATABASE_URL`. Se abre un pool por petición, porque Workers no permite reutilizar conexiones entre peticiones.
- **Caché:** Workers KV (binding `CACHE`, namespace `invierta-cache`) en lugar de Redis.
- **Sesiones de Astro:** Workers KV (binding `SESSION`, namespace `invierta-session`).
- **Sincronización diaria con SIMI:** Cron Trigger a las 08:00 UTC ([`src/worker.ts`](./src/worker.ts)) en lugar de `setInterval`.

Prueba local del Worker:

```bash
cp .dev.vars.example .dev.vars   # completar los valores
npm run build:cloudflare
npx wrangler dev                 # http://localhost:8787
```

## Documentación adicional

- [`SIMI_API_DOCUMENTACION.md`](./SIMI_API_DOCUMENTACION.md) — endpoints y formato de respuesta de la API de SIMI.
- [`docs/simi-db-cache.md`](./docs/simi-db-cache.md) — diseño de la caché de propiedades.
