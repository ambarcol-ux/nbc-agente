// Cuenta de TikTok de cada empresa: claves cifradas y renovación diaria.
import type { admin } from './supabase';
import { cifrar, descifrar } from './cifrado.ts';
import { renovarClaves, type Claves } from './tiktok.ts';

type SB = ReturnType<typeof admin>;
type Fila = { negocio_id: string; business_id: string; acceso_cifrado: string; renovacion_cifrada: string; acceso_vence_at: string; updated_at: string };

const COLUMNAS = 'negocio_id, business_id, acceso_cifrado, renovacion_cifrada, acceso_vence_at, updated_at';
const fila = (c: Claves) => ({ acceso_cifrado: cifrar(c.acceso), renovacion_cifrada: cifrar(c.renovacion), acceso_vence_at: c.accesoVence, renovacion_vence_at: c.renovacionVence, updated_at: new Date().toISOString() });

export async function guardarCuenta(sb: SB, negocioId: string, c: Claves, usuario: string | null) {
  return (await sb.from('tiktok_cuentas').upsert({ negocio_id: negocioId, business_id: c.businessId, usuario, ...fila(c) })).error;
}

const leer = async (sb: SB, negocioId: string) => (await sb.from('tiktok_cuentas').select(COLUMNAS).eq('negocio_id', negocioId).maybeSingle<Fila>()).data;
const sirve = (f: Fila) => Date.parse(f.acceso_vence_at) - Date.now() > 10 * 60e3;

const abrir = (f: Fila) => ({ businessId: f.business_id, acceso: descifrar(f.acceso_cifrado) });

// Cada renovación anula la clave anterior, así que solo una petición a la vez puede renovar. updated_at hace de turno:
// quien logra cambiarlo renueva y las demás esperan. Si se cae a la mitad, el turno queda libre a los 20 segundos.
const TURNO = 20e3, ESPERA = 500;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tomarTurno(sb: SB, f: Fila) {
  if (Date.now() - Date.parse(f.updated_at) < TURNO) return false;
  const { data } = await sb.from('tiktok_cuentas').update({ updated_at: new Date().toISOString() }).eq('negocio_id', f.negocio_id).eq('updated_at', f.updated_at).select('negocio_id');
  return !!data?.length;
}

async function renovar(sb: SB, f: Fila) {
  let c: Claves;
  try { c = await renovarClaves(descifrar(f.renovacion_cifrada)); }
  catch (e) {
    await sb.from('tiktok_cuentas').update({ updated_at: new Date(0).toISOString() }).eq('negocio_id', f.negocio_id).eq('renovacion_cifrada', f.renovacion_cifrada);
    throw e;
  }
  // La clave anterior ya no sirve: si no se guarda la nueva, mañana habría que volver a conectar la cuenta
  const nueva = fila(c);
  for (let i = 1; i <= 4; i++) {
    const { error } = await sb.from('tiktok_cuentas').update(nueva).eq('negocio_id', f.negocio_id).eq('renovacion_cifrada', f.renovacion_cifrada);
    if (!error) break;
    console.error(`[tiktok] no se guardó la clave renovada (intento ${i})`, f.negocio_id, error.message);
    if (i < 4) await esperar(i * ESPERA);
  }
  return { businessId: f.business_id, acceso: c.acceso };
}

/** Clave vigente de la empresa. TikTok la vence cada día, así que se renueva al usarla. */
export async function cuentaTiktok(sb: SB, negocioId: string): Promise<{ businessId: string; acceso: string } | null> {
  for (const limite = Date.now() + TURNO + 5e3; ;) {
    const f = await leer(sb, negocioId);
    if (!f) return null;
    if (sirve(f)) return abrir(f);
    if (await tomarTurno(sb, f)) return renovar(sb, f);
    if (Date.now() > limite) throw new Error('Otra petición no terminó de renovar la clave de TikTok');
    await esperar(ESPERA);
  }
}
