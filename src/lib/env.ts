import { getEnv as getPlatformEnv } from '#platform';

/**
 * Lee una variable de entorno o secreto en tiempo de ejecución.
 *
 * Astro incrusta en el build los valores de `import.meta.env.*` privados, lo que
 * en Cloudflare obligaría a meter los secretos en el build. Con esta función se
 * leen al ejecutarse: de process.env en Railway y del `env` del Worker en Cloudflare.
 */
export function getEnv(name: string): string | undefined {
  return getPlatformEnv(name);
}

/** Igual que getEnv, pero devuelve '' si no existe y quita espacios. */
export function getEnvTrimmed(name: string): string {
  return (getEnv(name) ?? '').trim();
}
