// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import node from '@astrojs/node';
import { fileURLToPath } from 'node:url';

// Código específico de la plataforma (variables de entorno, conexión a
// PostgreSQL y caché remota). Ver src/platform/.
const platformModule = fileURLToPath(new URL('./src/platform/node.ts', import.meta.url));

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
  adapter: node({
    mode: 'standalone'
  }),
  security: {
    checkOrigin: false
  }
});
