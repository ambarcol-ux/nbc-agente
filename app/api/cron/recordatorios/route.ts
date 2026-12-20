import { admin } from '@/lib/supabase';
import { cronValido, json } from '@/lib/api';
import { enviarPlantilla } from '@/lib/whatsapp';
import { textoHora } from '@/lib/agenda';

// Agenda y citas: recordatorio por WhatsApp (plantilla aprobada) a las citas de las próximas 24 horas, con su enlace de llegada.
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const sb = admin();
  const ahora = new Date(), en24 = new Date(ahora.getTime() + 24 * 3600e3);
  const { data: citas } = await sb.from('citas').select('id, negocio_id, inicio, codigo_llegada, contacto:contactos(nombre, wa_id, canal)')
    .eq('estado', 'agendada').is('recordatorio_at', null).gte('inicio', ahora.toISOString()).lte('inicio', en24.toISOString()).limit(500);
  const sitio = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
  let enviados = 0;
  const negocios = new Map<string, { phone_number_id: string | null; wa_token: string | null; plantilla_recordatorio: string | null } | null>();
  for (const c of citas ?? []) {
    if (!negocios.has(c.negocio_id)) {
      const { data } = await sb.from('negocios').select('phone_number_id, wa_token, plantilla_recordatorio').eq('id', c.negocio_id).maybeSingle();
      negocios.set(c.negocio_id, data);
    }
    const n = negocios.get(c.negocio_id);
    const k = c.contacto as unknown as { nombre: string | null; wa_id: string; canal: string } | null;
    if (!n?.plantilla_recordatorio || !n.phone_number_id || !n.wa_token || k?.canal !== 'whatsapp') continue;
    try {
      await enviarPlantilla({ phoneNumberId: n.phone_number_id, token: n.wa_token }, k.wa_id, n.plantilla_recordatorio, [k.nombre?.split(' ')[0] || 'Hola', textoHora(new Date(c.inicio)), `${sitio}/llegada/${c.codigo_llegada}`]);
      await sb.from('citas').update({ recordatorio_at: new Date().toISOString() }).eq('id', c.id);
      enviados++;
    } catch (e) { console.error('[recordatorio]', c.id, e); }
  }
  return json({ enviados });
}
