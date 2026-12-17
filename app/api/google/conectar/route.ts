import { redirect } from 'next/navigation';
import { json, permiso } from '@/lib/api';
import { urlConexion } from '@/lib/agenda';

// Lleva al dueño a autorizar su Google Calendar
export async function GET(req: Request) {
  const u = new URL(req.url);
  const id = u.searchParams.get('n');
  const p = await permiso(id);
  if (!p || p.negocio.plan === 'responde') return json({ error: 'Sin permiso' }, 403);
  redirect(urlConexion(p.negocio.id, u.origin));
}
