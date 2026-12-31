import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { randomBytes } from 'node:crypto';
import { json, conModulo, permisoDueno, SOLO_DUENO } from '@/lib/api';
import { urlConexion } from '@/lib/agenda';

// Lleva al dueño a autorizar su Google Calendar
export async function GET(req: Request) {
  const u = new URL(req.url);
  const id = u.searchParams.get('n');
  const p = await conModulo(id, 'agenda');
  if (!p) return json({ error: 'Sin permiso' }, 403);
  if (!(await permisoDueno(id))) return json({ error: SOLO_DUENO }, 403);
  const nonce = randomBytes(24).toString('hex');
  (await cookies()).set('g_estado', nonce, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/google', maxAge: 600 });
  redirect(urlConexion(p.negocio.id, u.origin, nonce));
}
