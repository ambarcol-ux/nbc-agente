// Remarketing por etapa (módulo de remarketing): plantilla aprobada de WhatsApp a quien autorizó lo comercial.
import { admin } from './supabase';
import { canalDeContacto } from './procesar';

type SB = ReturnType<typeof admin>;
export type Filtro = { etapas?: string[]; temperaturas?: string[]; dias_sin_hablar?: number };

export function destinatarios(sb: SB, negocioId: string, f: Filtro) {
  let q = sb.from('contactos').select('id, wa_id, nombre', { count: 'exact' }).eq('negocio_id', negocioId).eq('canal', 'whatsapp')
    .eq('comercial', true).not('consentimiento_at', 'is', null).eq('en_humano', false);
  if (f.etapas?.length) q = q.in('etapa', f.etapas);
  if (f.temperaturas?.length) q = q.in('temperatura', f.temperaturas);
  if (f.dias_sin_hablar) q = q.lte('ultimo_mensaje_at', new Date(Date.now() - f.dias_sin_hablar * 864e5).toISOString());
  return q.limit(1000);
}

export async function enviarCampana(sb: SB, campanaId: string) {
  const { data: c } = await sb.from('campanas').select('*').eq('id', campanaId).single();
  if (!c || c.enviada_at) return { enviados: 0, error: 'La campaña ya se envió' };
  const canal = await canalDeContacto(sb, c.negocio_id, 'whatsapp');
  if (!canal?.plantilla) return { enviados: 0, error: 'WhatsApp no está conectado' };
  await sb.from('campanas').update({ enviada_at: new Date().toISOString() }).eq('id', c.id); // evita doble envío
  const { data: lista } = await destinatarios(sb, c.negocio_id, c.filtro as Filtro);
  let enviados = 0;
  for (const k of lista ?? []) {
    try {
      const id = await canal.plantilla(k.wa_id, c.plantilla, [k.nombre?.split(' ')[0] || 'Hola']);
      await sb.from('mensajes').insert({ negocio_id: c.negocio_id, contacto_id: k.id, direccion: 'saliente', autor: 'campana', campana_id: c.id, texto: `[campaña ${c.nombre} · plantilla ${c.plantilla}]`, wa_message_id: id ?? null });
      enviados++;
    } catch (e) { console.error('[campana]', k.id, e); }
    await new Promise((r) => setTimeout(r, 80)); // ritmo suave para no chocar con los límites de Meta
  }
  await sb.from('campanas').update({ enviados }).eq('id', c.id);
  return { enviados };
}

/** Cuántos de los que recibieron la campaña respondieron después. */
export async function respuestasCampana(sb: SB, campanaId: string, enviadaAt: string) {
  const { data: env } = await sb.from('mensajes').select('contacto_id').eq('campana_id', campanaId);
  const ids = [...new Set((env ?? []).map((m) => m.contacto_id))];
  if (!ids.length) return 0;
  const { data: r } = await sb.from('mensajes').select('contacto_id').in('contacto_id', ids).eq('direccion', 'entrante').gte('created_at', enviadaAt);
  return new Set((r ?? []).map((m) => m.contacto_id)).size;
}
