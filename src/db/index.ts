import * as schema from './schema';
import { db } from '#platform';

// La conexión depende de la plataforma (src/platform/): en Railway es un
// pg.Pool global; en Cloudflare Workers, un pool por petición (Hyperdrive).
export { db, schema };
