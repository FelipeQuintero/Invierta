// Tipos mínimos del módulo `cloudflare:workers` usados en src/platform/cloudflare.ts.
// No se incluyen los tipos completos del runtime de Workers en tsconfig porque
// cambian tipos globales (Request, Response...) también para el código de Node.
// Para tipos completos: `npm run cf:typegen` genera .cloudflare/types/index.d.ts.
declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}
