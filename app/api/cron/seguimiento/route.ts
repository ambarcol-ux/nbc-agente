import { json, cronValido } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { enviarPlantilla } from '@/lib/whatsapp';

// Módulo de remarketing: seguimiento automático por WhatsApp (Instagram y Messenger no permiten escribir pasadas 24 horas) a quien no respondió (24 horas, 3 días, 7 días) con plantilla aprobada.
const ESPERAS = [24, 72, 168];

export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const sb = admin();
  const { data: negocios } = await sb.from('negocios').select('id, phone_number_id, wa_token, plantilla_seguimiento').eq('estado', 'activo').not('plantilla_seguimiento', 'is', null);
  const { data: conModulo } = await sb.from('negocio_modulos').select('negocio_id').eq('modulo', 'remarketing').eq('activo', true);
  const ids = new Set((conModulo ?? []).map((x) => x.negocio_id));
  let enviados = 0;
  for (const n of (negocios ?? []).filter((x) => ids.has(x.id))) {
    const { data: contactos } = await sb.from('contactos').select('id, wa_id, nombre, ultimo_mensaje_at')
      .eq('negocio_id', n.id).eq('canal', 'whatsapp').in('etapa', ['conversando', 'interesado', 'negociando']).eq('en_humano', false).not('consentimiento_at', 'is', null).eq('comercial', true)
      .lte('ultimo_mensaje_at', new Date(Date.now() - 24 * 3600e3).toISOString()).limit(200);
    for (const c of contactos ?? []) {
      const { count } = await sb.from('mensajes').select('id', { count: 'exact', head: true }).eq('contacto_id', c.id).eq('autor', 'seguimiento').gte('created_at', c.ultimo_mensaje_at!);
      const hechos = count ?? 0;
      if (hechos >= ESPERAS.length) continue;
      const horas = (Date.now() - new Date(c.ultimo_mensaje_at!).getTime()) / 3600e3;
      if (horas < ESPERAS[hechos]) continue;
      try {
        const id = await enviarPlantilla({ phoneNumberId: n.phone_number_id!, token: n.wa_token! }, c.wa_id, n.plantilla_seguimiento!, [c.nombre?.split(' ')[0] || 'Hola']);
        await sb.from('mensajes').insert({ negocio_id: n.id, contacto_id: c.id, direccion: 'saliente', autor: 'seguimiento', texto: `[plantilla ${n.plantilla_seguimiento} · seguimiento ${hechos + 1}]`, wa_message_id: id ?? null });
        enviados++;
      } catch (e) { console.error('[seguimiento]', c.id, e); }
    }
  }
  return json({ ok: true, enviados });
}
