import { z } from 'zod';
import { json, leer, permisoDueno, SOLO_DUENO } from '@/lib/api';
import { cifrar } from '@/lib/cifrado';
import { mensajeVisible } from '@/lib/errores';
import { admin } from '@/lib/supabase';
import { GRAPH } from '@/lib/whatsapp';

// Los que se piden en ConectarRedes, con lo que deja de funcionar si la persona los quita en la ventana de Meta
const PERMISOS: Record<string, string> = {
  pages_messaging: 'mensajes de Messenger', pages_manage_metadata: 'recibir mensajes', pages_read_engagement: 'leer la página',
  instagram_basic: 'cuenta de Instagram', instagram_manage_messages: 'mensajes de Instagram', instagram_manage_comments: 'comentarios de Instagram',
};

const Cuerpo = z.object({ negocio_id: z.string().uuid(), token: z.string().min(1).max(2000), page_id: z.string().max(40).optional() });

// Conecta Instagram y Messenger (todos los planes): página de Facebook + cuenta de Instagram profesional enlazada.
export async function POST(req: Request) {
  const b = await leer(req, Cuerpo);
  if (!b) return json({ error: 'Datos incompletos' }, 400);
  const p = await permisoDueno(b.negocio_id);
  if (!p) return json({ error: SOLO_DUENO }, 403);
  try {
    // Token de larga duración: así el token de la página no vence
    const q = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: process.env.NEXT_PUBLIC_META_APP_ID!, client_secret: process.env.META_APP_SECRET!, fb_exchange_token: b.token });
    const largo = await (await fetch(`${GRAPH()}/oauth/access_token?${q}`)).json();
    if (!largo.access_token) throw Object.assign(new Error(largo.error?.message ?? 'Meta no entregó el permiso'), { meta: largo.error });
    const pags = await (await fetch(`${GRAPH()}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${largo.access_token}`)).json();
    const paginas = (pags.data ?? []) as { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[];
    if (!paginas.length) return json({ error: 'Tu usuario no administra ninguna página de Facebook.' }, 400);
    const pag = b.page_id ? paginas.find((x) => x.id === b.page_id) : paginas.length === 1 ? paginas[0] : null;
    if (!pag) return json({ elegir: paginas.map((x) => ({ id: x.id, nombre: x.name, instagram: x.instagram_business_account?.username ?? null })) });
    const sus = await fetch(`${GRAPH()}/${pag.id}/subscribed_apps`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ subscribed_fields: 'messages,messaging_postbacks,messaging_referrals', access_token: pag.access_token }) });
    if (!sus.ok) { const m = (await sus.json().catch(() => ({}))).error; throw Object.assign(new Error(`No se pudo suscribir la página: ${m?.message}`), { meta: m }); }
    const { error } = await admin().from('negocios').update({ fb_page_id: pag.id, ig_id: pag.instagram_business_account?.id ?? null, page_token: cifrar(pag.access_token) }).eq('id', b.negocio_id);
    if (error?.code === '23505') return json({ error: 'Esa página o ese Instagram ya está conectado a otra empresa de la plataforma.' }, 409);
    if (error) throw new Error(`Meta conectó la página, pero no se pudo guardar: ${error.message}`);
    const dados = await (await fetch(`${GRAPH()}/me/permissions?access_token=${largo.access_token}`)).json().catch(() => ({})) as { data?: { permission: string; status: string }[] };
    const faltan = dados.data ? Object.entries(PERMISOS).filter(([k]) => !dados.data!.some((x) => x.permission === k && x.status === 'granted')).map(([, v]) => v) : [];
    return json({ ok: true, pagina: pag.name, instagram: pag.instagram_business_account?.username ?? null, faltan });
  } catch (e) {
    console.error('[conectar redes]', b.negocio_id, (e as Error).message);
    return json({ error: mensajeVisible(e, 'No se pudo conectar con Meta. Intenta de nuevo.') }, 502);
  }
}
