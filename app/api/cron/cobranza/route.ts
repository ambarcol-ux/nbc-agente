import { admin } from '@/lib/supabase';
import { cronValido, json, modulosNegocio } from '@/lib/api';
import { hoyBogota } from '@/lib/lotes';
import { avisadoHoy, avisoQueToca, horarioDeCobro } from '@/lib/cobranza';
import { configCobranza, enviarRecordatorio, negocioCobranza, type FilaPago } from '@/lib/cobranza-servidor';

export const maxDuration = 300;

// Recordatorios de pago, cada día a las 8:30 a. m. (nunca domingos ni festivos: Ley 2300 de 2023).
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const r = { enviados: 0, errores: 0 };
  if (!horarioDeCobro()) return json({ ...r, fueraDeHorario: true });
  const sb = admin(), hoy = hoyBogota();
  const { data: mods } = await sb.from('negocio_modulos').select('negocio_id, negocio:negocios(plan)').eq('modulo', 'cobranza').eq('activo', true);
  for (const m of mods ?? []) {
    try {
      const n = await negocioCobranza(sb, m.negocio_id);
      const cfg = await configCobranza(sb, m.negocio_id);
      if (!n?.phone_number_id || !n.wa_token || !cfg.plantilla) continue;
      const conPagos = (await modulosNegocio(sb, n.id, (m.negocio as unknown as { plan: string }).plan)).has('pagos');
      const { data: filas } = await sb.from('pagos_pendientes').select('*').eq('negocio_id', n.id).eq('estado', 'pendiente').order('vence').limit(1000);
      const escritos = new Set((filas as FilaPago[] ?? []).filter((p) => avisadoHoy(p, hoy)).map((p) => p.contacto_id));
      for (const p of (filas ?? []) as FilaPago[]) {
        if (escritos.has(p.contacto_id) || !avisoQueToca(p, cfg, hoy)) continue; // máximo un aviso al día por cliente
        escritos.add(p.contacto_id);
        try { if (await enviarRecordatorio(sb, n, cfg, conPagos, p)) r.errores++; else r.enviados++; }
        catch (e) { r.errores++; console.error('[cobranza]', p.id, e); }
      }
    } catch (e) { r.errores++; console.error('[cobranza]', m.negocio_id, e); }
  }
  return json(r);
}
