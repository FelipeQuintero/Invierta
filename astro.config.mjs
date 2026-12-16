// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import node from '@astrojs/node';
import { fileURLToPath } from 'node:url';

// El mismo código se despliega en dos sitios:
// - Railway (por defecto): adaptador Node en modo standalone, como siempre.
// - Cloudflare Workers: con DEPLOY_TARGET=cloudflare en el build. En Workers Builds
//   también se detecta solo, porque Cloudflare define WORKERS_CI en sus builds
//   (Railway no la define).
const isCloudflare =
  process.env.DEPLOY_TARGET === 'cloudflare' || process.env.WORKERS_CI === '1';

// El adaptador de Cloudflare solo se carga cuando hace falta, para que el build
// de Railway no dependa de él. El sitio no usa astro:assets, así que no se pide
// el binding de Cloudflare Images.
const adapter = isCloudflare
  ? (await import('@astrojs/cloudflare')).default({ imageService: 'passthrough' })
  : node({ mode: 'standalone' });

// Código específico de cada plataforma (variables de entorno, conexión a
// PostgreSQL y caché remota). Ver src/platform/.
const platformModule = fileURLToPath(
  new URL(isCloudflare ? './src/platform/cloudflare.ts' : './src/platform/node.ts', import.meta.url)
);

// https://astro.build/config
export default defineConfig({
  integrations: [react()],
  // Venta y arriendo ahora se despliegan dentro de /publica; se conservan las URLs viejas ya indexadas.
  redirects: {
    '/publica/venta': { status: 301, destination: '/publica' },
    '/publica/arriendo': { status: 301, destination: '/publica' },
  },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '#platform': platformModule,
      },
    },
  },
  adapter,
  security: {
    checkOrigin: false
  }
});
