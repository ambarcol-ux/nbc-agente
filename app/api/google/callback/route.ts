import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { timingSafeEqual } from 'node:crypto';
import { json, permisoDueno } from '@/lib/api';
import { cifrar } from '@/lib/cifrado';
import { admin } from '@/lib/supabase';
import { cambiarCodigo } from '@/lib/agenda';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get('code');
  const [id, nonce = ''] = (u.searchParams.get('state') ?? '').split('.');
  // El state debe traer el mismo número de un solo uso que dejamos en la cookie al empezar la conexión
  const jar = await cookies();
  const esperado = jar.get('g_estado')?.value ?? '';
  jar.delete({ name: 'g_estado', path: '/api/google' });
  const a = Buffer.from(nonce), b = Buffer.from(esperado);
  if (!esperado || a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: 'La conexión venció o no la iniciaste tú. Vuelve a intentarlo desde el panel.' }, 403);
  const p = await permisoDueno(id); // solo el dueño termina la conexión
  if (!p || !code) return json({ error: 'No autorizado' }, 403);
  let ok = true;
  try { await admin().from('negocios').update({ google_refresh_token: cifrar(await cambiarCodigo(code, u.origin)) }).eq('id', p.negocio.id); }
  catch (e) { console.error('[google]', e); ok = false; }
  redirect(`/panel/${p.negocio.id}/integraciones?google=${ok ? 'ok' : 'error'}`);
}
