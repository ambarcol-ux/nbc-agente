import { redirect } from 'next/navigation';
import { json, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { cambiarCodigo } from '@/lib/agenda';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get('code'), id = u.searchParams.get('state');
  const p = await permiso(id); // solo quien puede ver el negocio termina la conexión
  if (!p || !code) return json({ error: 'No autorizado' }, 403);
  let ok = true;
  try { await admin().from('negocios').update({ google_refresh_token: await cambiarCodigo(code, u.origin) }).eq('id', p.negocio.id); }
  catch (e) { console.error('[google]', e); ok = false; }
  redirect(`/panel/${p.negocio.id}/integraciones?google=${ok ? 'ok' : 'error'}`);
}
