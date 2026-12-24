import { json, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { canalDeContacto, registrarVenta, sugerir } from '@/lib/procesar';
import { problemaDeClave } from '@/lib/claude';
import { DEMO } from '@/lib/demo';
import { huellaActual } from '@/lib/chats';

// La pantalla de chats pregunta aquí si hay algo nuevo. Solo lee, y con los permisos de quien pregunta.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const p = await permiso(q.get('negocio_id'));
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const huella = await huellaActual(p.sb, p.negocio.id, { c: q.get('c') ?? undefined, t: q.get('t') ?? undefined, e: q.get('e') ?? undefined });
  return huella ? json({ huella }) : json({ error: 'No se pudo consultar' }, 503);
}

// Una persona del negocio responde desde el panel, toma la conversación o se la devuelve al agente.
export async function POST(req: Request) {
  const { negocio_id, contacto_id, accion, texto, valor } = await req.json() as { negocio_id: string; contacto_id: string; accion: 'responder' | 'tomar' | 'devolver' | 'venta' | 'sugerir'; texto?: string; valor?: number };
  if (!['responder', 'tomar', 'devolver', 'venta', 'sugerir'].includes(accion) || (texto !== undefined && (typeof texto !== 'string' || texto.length > 4096))
    || (valor !== undefined && (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 1e10))) return json({ error: 'Datos inválidos' }, 400);
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const { data: c } = await p.sb.from('contactos').select('id, wa_id, canal').eq('id', contacto_id).eq('negocio_id', negocio_id).single();
  if (!c) return json({ error: 'Cliente no encontrado' }, 404);
  const yo = (await p.sb.auth.getUser()).data.user?.id ?? null;
  if (accion === 'tomar') await p.sb.from('contactos').update({ en_humano: true, asignado_a: yo, motivo_humano: 'Lo tomó una persona desde el panel', ia_pausada_at: new Date().toISOString() }).eq('id', c.id);
  if (accion === 'devolver') await p.sb.from('contactos').update({ en_humano: false, asignado_a: null, motivo_humano: null, ia_pausada_at: null }).eq('id', c.id);
  if (accion === 'sugerir') {
    // Sugerencia con IA a pedido (botón "Sugerir con IA" del chat). No envía nada.
    if (DEMO) return json({ ok: true, sugerencia: '¡Hola! Con gusto te ayudo. ¿Para cuántas personas sería y qué día lo necesitas? (sugerencia de ejemplo del modo demo)' });
    try {
      const r = await sugerir(admin(), negocio_id, c.id);
      return r.texto ? json({ ok: true, sugerencia: r.texto }) : json({ error: 'La IA no pudo sugerir una respuesta para este chat.' }, 422);
    } catch (e) { return json({ error: problemaDeClave(e) ?? 'La IA no respondió. Intenta de nuevo.' }, 502); }
  }
  if (accion === 'venta') {
    await registrarVenta(admin(), negocio_id, c.id, valor ?? 0, 'humano');
  }
  if (accion === 'responder' && texto?.trim()) {
    const canal = await canalDeContacto(admin(), negocio_id, c.canal).catch(() => null);
    if (!canal) return json({ error: `El canal ${c.canal} no está conectado` }, 400);
    try {
      const id = await canal.texto(c.wa_id, texto);
      await p.sb.from('mensajes').insert({ negocio_id, contacto_id, direccion: 'saliente', autor: 'humano', texto, wa_message_id: id ?? null });
      await p.sb.from('contactos').update({ en_humano: true, asignado_a: yo, ia_pausada_at: new Date().toISOString(), ia_sugerencia: null }).eq('id', c.id);
    } catch (e) {
      if (c.canal === 'tiktok') return json({ error: 'TikTok no dejó enviar el mensaje. Solo permite responder en las 48 horas siguientes al último mensaje del cliente, y máximo 10 mensajes si no ha vuelto a escribir.', detalle: (e as Error).message }, 502);
      return json({ error: 'No se pudo enviar. Si pasaron más de 24 horas desde su último mensaje, WhatsApp exige una plantilla aprobada (Instagram y Messenger no permiten escribir).', detalle: (e as Error).message }, 502);
    }
  }
  return json({ ok: true });
}
