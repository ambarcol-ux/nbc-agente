import { json, cronValido } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { cifrarPendientes } from '@/lib/cifrar-pendientes';
import { cicloFacturacion } from '@/lib/facturacion';

// Diario: crea implementación, mensualidad y extras que falten, y pausa o reactiva por cartera.
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const cifrados = await cifrarPendientes(admin()).catch((e) => { console.error('[cifrar]', (e as Error).message); return 0; });
  return json({ ok: true, cifrados, ...(await cicloFacturacion(admin())) });
}
