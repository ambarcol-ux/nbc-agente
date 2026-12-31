import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { randomBytes } from 'node:crypto';
import { json, permisoDueno, SOLO_DUENO } from '@/lib/api';
import { sitioTiktok, tiktokListo, urlPermiso } from '@/lib/tiktok';

// Lleva al dueño a autorizar su cuenta de TikTok
export async function GET(req: Request) {
  const u = new URL(req.url);
  const p = await permisoDueno(u.searchParams.get('n'));
  if (!p) return json({ error: SOLO_DUENO }, 403);
  if (!tiktokListo()) return json({ error: 'TikTok todavía no está disponible.' }, 503);
  // TikTok solo regresa a la dirección registrada: desde otro dominio se perdería la sesión
  if (u.origin !== sitioTiktok()) redirect(`${sitioTiktok()}/panel/${p.negocio.id}/integraciones`);
  const nonce = randomBytes(24).toString('hex');
  (await cookies()).set('tt_estado', nonce, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/tiktok', maxAge: 600 });
  redirect(urlPermiso(`${p.negocio.id}.${nonce}`));
}
