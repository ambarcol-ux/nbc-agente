import { z } from 'zod';
import { json, permiso } from '@/lib/api';
import { DEMO } from '@/lib/demo';
import { borrarComentario, errorInstagram, mensajePrivado, ocultarComentario, responderComentario } from '@/lib/instagram';
import { guardarPrivado } from '@/lib/procesar';
import { admin } from '@/lib/supabase';

const Base = { negocio_id: z.string().uuid(), comentario_id: z.string().regex(/^\w{1,60}$/) };
const Texto = z.string().trim().min(1).max(1000);
const Cuerpo = z.discriminatedUnion('accion', [
  z.object({ ...Base, accion: z.literal('responder'), texto: Texto }),
  z.object({ ...Base, accion: z.literal('privado'), texto: Texto, usuario: z.string().max(60).optional() }),
  z.object({ ...Base, accion: z.enum(['ocultar', 'mostrar', 'borrar']) }),
]);

// Una persona del negocio atiende un comentario de Instagram. El token de la página limita a Meta a sus propios comentarios.
export async function POST(req: Request) {
  const b = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!b.success) return json({ error: 'Escribe un texto de máximo 1.000 caracteres.' }, 400);
  const d = b.data;
  if (!(await permiso(d.negocio_id))) return json({ error: 'Sin permiso' }, 403);
  const sb = admin();
  const { data: n, error } = await sb.from('negocios').select('ig_id, fb_page_id, page_token').eq('id', d.negocio_id).single();
  if (error) return json({ error: 'No se pudo leer la conexión de Instagram. Intenta de nuevo.' }, 500);
  if (!n.ig_id || !n.fb_page_id || !n.page_token) return json({ error: 'Primero conecta Instagram en Integraciones.' }, 409);
  if (DEMO) {
    const t = () => sb.from('comentarios_demo');
    if (d.accion === 'responder') {
      const { data: c } = await t().select('*').eq('id', d.comentario_id).single();
      await t().update({ replies: { data: [...(c?.replies?.data ?? []), { id: `r${Date.now()}`, text: d.texto, username: 'lafogata.villavo', timestamp: new Date().toISOString() }] } }).eq('id', d.comentario_id);
    } else if (d.accion === 'borrar') await t().delete().eq('id', d.comentario_id);
    else if (d.accion === 'privado') await guardarPrivado(sb, d.negocio_id, `demo-${d.comentario_id}`, d.usuario, d.texto);
    else await t().update({ hidden: d.accion === 'ocultar' }).eq('id', d.comentario_id);
    return json({ ok: true });
  }
  try {
    if (d.accion === 'responder') await responderComentario(d.comentario_id, n.page_token, d.texto);
    else if (d.accion === 'borrar') await borrarComentario(d.comentario_id, n.page_token);
    else if (d.accion !== 'privado') await ocultarComentario(d.comentario_id, n.page_token, d.accion === 'ocultar');
    else {
      const r = await mensajePrivado(n.fb_page_id, n.page_token, d.comentario_id, d.texto);
      // El mensaje ya salió: si no se puede guardar en el CRM, no se le pide a la persona que lo repita
      if (r.recipient_id) await guardarPrivado(sb, d.negocio_id, r.recipient_id, d.usuario, d.texto, r.message_id).catch((e) => console.error('[comentarios] no se guardó en el CRM', d.negocio_id, e));
    }
    return json({ ok: true });
  } catch (e) {
    console.error('[comentarios]', d.accion, d.negocio_id, (e as Error).message);
    return json({ error: errorInstagram(e) }, 502);
  }
}
