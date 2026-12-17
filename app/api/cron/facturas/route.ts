import { json, cronValido } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { cicloFacturacion } from '@/lib/facturacion';

// Diario: crea implementación, mensualidad y extras que falten, y pausa o reactiva por cartera.
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  return json({ ok: true, ...(await cicloFacturacion(admin())) });
}
