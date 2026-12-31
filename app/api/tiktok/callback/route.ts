import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { timingSafeEqual } from 'node:crypto';
import { json, permisoDueno } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { activarAvisos, canjearCodigo, faltanPermisos, perfilCuenta, tiktokListo } from '@/lib/tiktok';
import { guardarCuenta } from '@/lib/tiktok-cuenta';

async function conectar(negocioId: string, codigo: string) {
  try {
    const c = await canjearCodigo(codigo);
    if (faltanPermisos(c)) return 'permisos';
    const perfil = await perfilCuenta(c.businessId, c.acceso);
    if (perfil.has_advanced_access === false) return 'general';
    await activarAvisos();
    const error = await guardarCuenta(admin(), negocioId, c, perfil.username ?? null);
    if (error?.code === '23505') return 'ocupada';
    if (error) throw new Error(error.message);
    return 'ok';
  } catch (e) { console.error('[tiktok conectar]', negocioId, (e as Error).message); return 'error'; }
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const [id, nonce = ''] = (u.searchParams.get('state') ?? '').split('.');
  // El state debe traer el mismo número de un solo uso que dejamos en la cookie al empezar la conexión
  const jar = await cookies();
  const esperado = jar.get('tt_estado')?.value ?? '';
  jar.delete({ name: 'tt_estado', path: '/api/tiktok' });
  const a = Buffer.from(nonce), b = Buffer.from(esperado);
  if (!tiktokListo() || !esperado || a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: 'La conexión venció o no la iniciaste tú. Vuelve a intentarlo desde el panel.' }, 403);
  const p = await permisoDueno(id);
  if (!p) return json({ error: 'No autorizado' }, 403);
  const codigo = u.searchParams.get('code');
  redirect(`/panel/${p.negocio.id}/integraciones?tiktok=${codigo ? await conectar(p.negocio.id, codigo) : 'cancelado'}`);
}
