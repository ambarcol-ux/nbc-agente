import { json, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { canalDeContacto, registrarVenta } from '@/lib/procesar';

// Una persona del negocio responde desde el panel, toma la conversación o se la devuelve al agente.
export async function POST(req: Request) {
  const { negocio_id, contacto_id, accion, texto, valor } = await req.json() as { negocio_id: string; contacto_id: string; accion: 'responder' | 'tomar' | 'devolver' | 'venta'; texto?: string; valor?: number };
  if (!['responder', 'tomar', 'devolver', 'venta'].includes(accion) || (texto !== undefined && (typeof texto !== 'string' || texto.length > 4096))
    || (valor !== undefined && (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 1e10))) return json({ error: 'Datos inválidos' }, 400);
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const { data: c } = await p.sb.from('contactos').select('id, wa_id, canal').eq('id', contacto_id).eq('negocio_id', negocio_id).single();
  if (!c) return json({ error: 'Cliente no encontrado' }, 404);
  const yo = (await p.sb.auth.getUser()).data.user?.id ?? null;
  if (accion === 'tomar') await p.sb.from('contactos').update({ en_humano: true, asignado_a: yo, motivo_humano: 'Lo tomó una persona desde el panel' }).eq('id', c.id);
  if (accion === 'devolver') await p.sb.from('contactos').update({ en_humano: false, asignado_a: null, motivo_humano: null }).eq('id', c.id);
  if (accion === 'venta') {
    await registrarVenta(admin(), negocio_id, c.id, valor ?? 0, 'humano');
  }
  if (accion === 'responder' && texto?.trim()) {
    const canal = await canalDeContacto(admin(), negocio_id, c.canal);
    if (!canal) return json({ error: `El canal ${c.canal} no está conectado` }, 400);
    try {
      const id = await canal.texto(c.wa_id, texto);
      await p.sb.from('mensajes').insert({ negocio_id, contacto_id, direccion: 'saliente', autor: 'humano', texto, wa_message_id: id ?? null });
      await p.sb.from('contactos').update({ en_humano: true, asignado_a: yo }).eq('id', c.id);
    } catch (e) { return json({ error: 'No se pudo enviar. Si pasaron más de 24 horas desde su último mensaje, WhatsApp exige una plantilla aprobada (Instagram y Messenger no permiten escribir).', detalle: (e as Error).message }, 502); }
  }
  return json({ ok: true });
}
