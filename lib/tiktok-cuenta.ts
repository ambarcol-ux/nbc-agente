// Cuenta de TikTok de cada empresa: claves cifradas y renovación diaria.
import type { admin } from './supabase';
import { cifrar, descifrar } from './cifrado';
import { renovarClaves, type Claves } from './tiktok';

type SB = ReturnType<typeof admin>;
type Fila = { negocio_id: string; business_id: string; acceso_cifrado: string; renovacion_cifrada: string; acceso_vence_at: string };

const COLUMNAS = 'negocio_id, business_id, acceso_cifrado, renovacion_cifrada, acceso_vence_at';
const fila = (c: Claves) => ({ acceso_cifrado: cifrar(c.acceso), renovacion_cifrada: cifrar(c.renovacion), acceso_vence_at: c.accesoVence, renovacion_vence_at: c.renovacionVence, updated_at: new Date().toISOString() });

export async function guardarCuenta(sb: SB, negocioId: string, c: Claves, usuario: string | null) {
  return (await sb.from('tiktok_cuentas').upsert({ negocio_id: negocioId, business_id: c.businessId, usuario, ...fila(c) })).error;
}

const leer = async (sb: SB, negocioId: string) => (await sb.from('tiktok_cuentas').select(COLUMNAS).eq('negocio_id', negocioId).maybeSingle<Fila>()).data;
const sirve = (f: Fila) => Date.parse(f.acceso_vence_at) - Date.now() > 10 * 60e3;

/** Clave vigente de la empresa. TikTok la vence cada día, así que se renueva al usarla. */
export async function cuentaTiktok(sb: SB, negocioId: string): Promise<{ businessId: string; acceso: string } | null> {
  const f = await leer(sb, negocioId);
  if (!f) return null;
  if (sirve(f)) return { businessId: f.business_id, acceso: descifrar(f.acceso_cifrado) };
  try {
    const c = await renovarClaves(descifrar(f.renovacion_cifrada));
    const { error } = await sb.from('tiktok_cuentas').update(fila(c)).eq('negocio_id', negocioId).eq('renovacion_cifrada', f.renovacion_cifrada);
    if (error) console.error('[tiktok] no se guardó la clave renovada', negocioId, error.message);
    return { businessId: f.business_id, acceso: c.acceso };
  } catch (e) {
    // Otro mensaje pudo renovarla al mismo tiempo
    const otra = await leer(sb, negocioId);
    if (otra && sirve(otra)) return { businessId: otra.business_id, acceso: descifrar(otra.acceso_cifrado) };
    throw e;
  }
}
