import { json, cronValido } from '@/lib/api';
import { admin } from '@/lib/supabase';

// Si un agente deja de responder, alerta al equipo técnico antes de que el cliente se dé cuenta.
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const sb = admin();
  const ahora = Date.now();
  const { data: negocios } = await sb.from('negocios').select('id, nombre').eq('estado', 'activo').eq('agente_activo', true);
  const caidos: string[] = [];
  for (const n of negocios ?? []) {
    const { data: entrantes } = await sb.from('mensajes').select('contacto_id, created_at, contactos!inner(en_humano, consentimiento_at)')
      .eq('negocio_id', n.id).eq('direccion', 'entrante')
      .gte('created_at', new Date(ahora - 2 * 3600e3).toISOString()).lte('created_at', new Date(ahora - 10 * 60e3).toISOString());
    let sinRespuesta = 0;
    for (const m of entrantes ?? []) {
      const c = m.contactos as unknown as { en_humano: boolean; consentimiento_at: string | null };
      if (c.en_humano || !c.consentimiento_at) continue;
      const { count } = await sb.from('mensajes').select('id', { count: 'exact', head: true }).eq('contacto_id', m.contacto_id).eq('direccion', 'saliente').gte('created_at', m.created_at);
      if (!count) sinRespuesta++;
    }
    if (sinRespuesta >= 2) {
      const { count: abierto } = await sb.from('tickets').select('id', { count: 'exact', head: true }).eq('negocio_id', n.id).eq('prioridad', 'critica').neq('estado', 'resuelto');
      if (!abierto) {
        await sb.from('tickets').insert({ negocio_id: n.id, asunto: `Agente sin responder: ${n.nombre}`, detalle: `${sinRespuesta} mensajes sin respuesta en las últimas 2 horas. Atender en máximo 2 horas hábiles.`, canal: 'monitoreo', prioridad: 'critica' });
        await sb.from('alertas').insert({ negocio_id: n.id, tipo: 'agente_caido', detalle: `${sinRespuesta} mensajes sin respuesta` });
        caidos.push(n.nombre);
      }
    }
  }
  return json({ ok: true, caidos });
}
