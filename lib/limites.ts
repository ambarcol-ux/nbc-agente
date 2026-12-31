// Límite de uso por persona y por IP. La cuenta vive en la base (migración 0016) porque cada petición puede caer en un servidor distinto.
import { createHash } from 'node:crypto';
import { DEMO } from './demo';
import { admin } from './supabase';

/** [usos, segundos] por persona. Por IP se permite el triple: una oficina entera sale por la misma. */
const LIMITES = {
  ia: [20, 60],            // sugerencias, asistentes y enseñar
  ia_dia: [500, 86_400],
  ia_pesada: [20, 3600],   // leer catálogos, 20 preguntas de prueba y marketing
  marcar: [30, 60],        // solo por IP
  agendar: [10, 600],      // solo por IP
} as const;
export type Limite = keyof typeof LIMITES;

export const AVISO_LIMITE = 'Hiciste muchas solicitudes seguidas. Espera un momento e intenta de nuevo.';

const ipDe = (h: Headers) => h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip');
// En la base solo queda una huella: ni la IP ni el usuario
const huella = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 32);

/** true si todavía puede. Si la cuenta falla se deja pasar: un problema del límite no debe apagar el servicio. */
export async function puedeUsar(h: Headers, uid: string | null, ...tipos: Limite[]): Promise<boolean> {
  if (DEMO) return true;
  const ip = ipDe(h), sb = admin();
  const r = await Promise.all(tipos.flatMap((t) => {
    const [max, segundos] = LIMITES[t];
    const cuentas: [string, number][] = [];
    if (uid) cuentas.push([`u:${uid}`, max]);
    if (ip) cuentas.push([`ip:${ip}`, max * 3]);
    return cuentas.map(async ([quien, tope]) => {
      const { data, error } = await sb.rpc('nbc_consumir', { p_clave: `${t}:${huella(quien)}`, p_max: tope, p_segundos: segundos });
      if (error) console.error('[limites]', t, error.message);
      return error ? true : data !== false;
    });
  }));
  return r.every(Boolean);
}

/** Para las rutas de la API: la respuesta 429 si se pasó, o null si puede seguir. */
export async function frenar(req: Request, uid: string | null, ...tipos: Limite[]) {
  return await puedeUsar(req.headers, uid, ...tipos) ? null : Response.json({ error: AVISO_LIMITE }, { status: 429, headers: { 'Retry-After': '60' } });
}
