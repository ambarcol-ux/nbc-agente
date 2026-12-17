import { json, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { enviarTexto } from '@/lib/whatsapp';

// Una persona del negocio responde desde el panel, toma la conversación o se la devuelve al agente.
export async function POST(req: Request) {
  const { negocio_id, contacto_id, accion, texto, valor } = await req.json() as { negocio_id: string; contacto_id: string; accion: 'responder' | 'tomar' | 'devolver' | 'venta'; texto?: string; valor?: number };
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const { data: c } = await p.sb.from('contactos').select('id, wa_id').eq('id', contacto_id).eq('negocio_id', negocio_id).single();
  if (!c) return json({ error: 'Cliente no encontrado' }, 404);
  if (accion === 'tomar') await p.sb.from('contactos').update({ en_humano: true, motivo_humano: 'Lo tomó una persona desde el panel' }).eq('id', c.id);
  if (accion === 'devolver') await p.sb.from('contactos').update({ en_humano: false, motivo_humano: null }).eq('id', c.id);
  if (accion === 'venta') {
    await p.sb.from('ventas').insert({ negocio_id, contacto_id, valor: valor ?? 0, por: 'humano' });
    await p.sb.from('contactos').update({ etapa: 'ganado', valor_venta: valor ?? null }).eq('id', c.id);
  }
  if (accion === 'responder' && texto?.trim()) {
    const { data: n } = await admin().from('negocios').select('phone_number_id, wa_token').eq('id', negocio_id).single();
    if (!n?.wa_token) return json({ error: 'WhatsApp no está conectado' }, 400);
    try {
      const id = await enviarTexto({ phoneNumberId: n.phone_number_id!, token: n.wa_token }, c.wa_id, texto);
      await p.sb.from('mensajes').insert({ negocio_id, contacto_id, direccion: 'saliente', autor: 'humano', texto, wa_message_id: id ?? null });
      await p.sb.from('contactos').update({ en_humano: true }).eq('id', c.id);
    } catch (e) { return json({ error: 'No se pudo enviar. Si pasaron más de 24 horas desde su último mensaje, WhatsApp exige una plantilla aprobada.', detalle: (e as Error).message }, 502); }
  }
  return json({ ok: true });
}
