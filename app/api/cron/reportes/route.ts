import { json, cronValido } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { calcular } from '@/lib/indicadores';
import { resumenReporte } from '@/lib/agente';
import { gastoPorAnuncio, type GastoAnuncio } from '@/lib/pauta';
import { enviarPlantilla, enviarTexto } from '@/lib/whatsapp';
import type { Plan } from '@/lib/planes';

export const maxDuration = 300;

// Reporte automático de resultados cada 15 días por WhatsApp.
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const sb = admin();
  const { data: negocios } = await sb.from('negocios').select('id, nombre, plan, phone_number_id, wa_token, humano_whatsapp, meta_ads_cuenta, meta_ads_token, plantilla_reporte').eq('estado', 'activo');
  const { data: mp } = await sb.from('negocio_modulos').select('negocio_id').eq('modulo', 'pauta').eq('activo', true);
  const conPauta = new Set((mp ?? []).map((x) => x.negocio_id));
  const hoy = new Date(); const desde = new Date(hoy.getTime() - 15 * 864e5);
  const enviados: string[] = [];
  for (const n of negocios ?? []) {
    const { data: ult } = await sb.from('reportes').select('hasta').eq('negocio_id', n.id).order('hasta', { ascending: false }).limit(1).maybeSingle();
    if (ult && new Date(ult.hasta).getTime() > hoy.getTime() - 15 * 864e5 + 3600e3) continue;
    let pauta: GastoAnuncio[] | undefined;
    if (conPauta.has(n.id) && n.meta_ads_cuenta && n.meta_ads_token) {
      pauta = await gastoPorAnuncio(n.meta_ads_cuenta, n.meta_ads_token, desde.toISOString().slice(0, 10), hoy.toISOString().slice(0, 10)).catch(() => undefined);
    }
    const ind = await calcular(sb, n.id, n.plan as Plan, desde, hoy, pauta);
    const simple = Object.fromEntries(Object.values(ind).map((x) => [x.nombre, x.valor]));
    const resumen = await resumenReporte(n.nombre, simple);
    const lineas = Object.values(ind).map((x) => `• ${x.nombre}: ${x.valor}`).join('\n');
    const { data: rep } = await sb.from('reportes').insert({ negocio_id: n.id, desde: desde.toISOString().slice(0, 10), hasta: hoy.toISOString().slice(0, 10), indicadores: ind, resumen }).select('id').single();
    if (n.humano_whatsapp && n.wa_token) {
      const canal = { phoneNumberId: n.phone_number_id!, token: n.wa_token };
      const plantilla = n.plantilla_reporte || process.env.META_PLANTILLA_REPORTE;
      try {
        if (plantilla) await enviarPlantilla(canal, n.humano_whatsapp, plantilla, [n.nombre, `${resumen}\n\n${lineas}`.slice(0, 1000)]);
        else await enviarTexto(canal, n.humano_whatsapp, `📊 Resultados de ${n.nombre}, últimos 15 días\n\n${resumen}\n\n${lineas}`);
        await sb.from('reportes').update({ enviado_at: new Date().toISOString() }).eq('id', rep!.id);
        enviados.push(n.nombre);
      } catch (e) { console.error('[reporte]', n.id, e); }
    }
  }
  return json({ ok: true, enviados });
}
