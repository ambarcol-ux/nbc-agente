import { admin } from '@/lib/supabase';
import { cronValido, json, modulosNegocio } from '@/lib/api';
import { crearEnlace, referencia, type Pasarela } from '@/lib/pagos';
import { enviarPlantilla } from '@/lib/whatsapp';
import { diasEntre, hoyBogota, sumarDias, ultimoCorte } from '@/lib/lotes';
import { anularVenta, cargarVentas, configLotes, generarLiquidaciones, sincronizarVenta } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';

export const maxDuration = 300;

// Lotes y comisiones, cada día a las 8 a. m.: libera separaciones vencidas, avisa las cuotas por WhatsApp y arma la liquidación de cada corte.
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const sb = admin(), hoy = hoyBogota();
  const r = { liberados: 0, avisos: 0, liquidaciones: 0, errores: 0 };
  const { data: mods } = await sb.from('negocio_modulos').select('negocio_id').eq('modulo', 'lotes').eq('activo', true);
  for (const { negocio_id: id } of mods ?? []) {
    try {
      const { data: n } = await sb.from('negocios').select('id, nombre, plan, estado, pausado_por_cartera, phone_number_id, wa_token, pasarela, pasarela_llave').eq('id', id).maybeSingle();
      if (!n || n.estado === 'pausado' || n.pausado_por_cartera) continue;
      const [cfg, modulos, ventas] = await Promise.all([configLotes(sb, id), modulosNegocio(sb, id, n.plan), cargarVentas(sb, id)]);
      for (const v of ventas) {
        if (v.estado === 'anulada' || v.estado === 'pagada' || v.contratoAnulado) continue;
        if (v.estado === 'separada' && v.firmada) await sincronizarVenta(sb, id, v.id);
        else if (v.estado === 'separada' && v.separada_hasta && v.separada_hasta < hoy) {
          // Sin plata de por medio se libera sola. Si ya pagó algo, lo decide una persona.
          if (!v.cartera.pagado) { await anularVenta(sb, id, v.id, 'Separación vencida sin pago', null); r.liberados++; continue; }
          if (diasEntre(v.separada_hasta, hoy) === 1) await sb.from('alertas').insert({ negocio_id: id, tipo: 'lotes', detalle: `Se venció la separación del lote ${v.lote} (${v.cliente}), que ya pagó ${pesos(v.cartera.pagado)}. Confirma la venta o anúlala.` });
        }
        // Avisos de cuotas: uno antes de vencer y, en mora, cada tantos días
        const px = v.cartera.proxima;
        if (!px || !cfg.plantilla_cuota || !n.phone_number_id || !n.wa_token || !v.contacto_id) continue;
        const enMora = px.estado === 'vencida';
        const toca = enMora ? !px.aviso_mora_at || Date.now() - Date.parse(px.aviso_mora_at) >= cfg.dias_mora * 864e5 - 3600e3 : px.vence <= sumarDias(hoy, cfg.dias_antes) && !px.aviso_previo_at;
        if (!toca) continue;
        const { data: k } = await sb.from('contactos').select('nombre, wa_id, canal').eq('id', v.contacto_id).maybeSingle();
        if (k?.canal !== 'whatsapp') continue;
        const valor = enMora ? v.cartera.mora : px.falta;
        try {
          const enlace = modulos.has('pagos') && n.pasarela && n.pasarela_llave ? await enlaceCuota(id, n.pasarela as Pasarela, n.pasarela_llave, v, valor).catch((e) => { console.error('[lotes enlace]', v.id, e); return null; }) : null;
          const wid = await enviarPlantilla({ phoneNumberId: n.phone_number_id, token: n.wa_token }, k.wa_id, cfg.plantilla_cuota, [v.cliente.split(' ')[0], `${v.lote} de ${v.proyecto}`, pesos(valor), px.vence, enlace ?? 'los medios de pago de siempre']);
          await sb.from('cuotas_lote').update({ [enMora ? 'aviso_mora_at' : 'aviso_previo_at']: new Date().toISOString() }).eq('id', px.id);
          await sb.from('mensajes').insert({ negocio_id: id, contacto_id: v.contacto_id, direccion: 'saliente', autor: 'sistema', texto: `[plantilla ${cfg.plantilla_cuota}] Lote ${v.lote}: ${pesos(valor)} ${enMora ? 'en mora desde' : 'vence'} ${px.vence}${enlace ? ` · ${enlace}` : ''}`, wa_message_id: wid ?? null });
          r.avisos++;
        } catch (e) { r.errores++; console.error('[lotes aviso]', v.id, e); }
      }
      if (modulos.has('aliados')) r.liquidaciones += await generarLiquidaciones(sb, id, ultimoCorte(cfg.periodicidad, hoy));
    } catch (e) { r.errores++; console.error('[lotes]', id, e); }
  }
  return json(r);

  /** Enlace de pago de la cuota. Se reutiliza el pendiente si es por el mismo valor. */
  async function enlaceCuota(negocioId: string, pasarela: Pasarela, llave: string, v: { id: string; lote: string; contacto_id: string | null }, valor: number) {
    const { data: ya } = await sb.from('cobros_chat').select('url').eq('negocio_id', negocioId).eq('venta_lote_id', v.id).eq('estado', 'pendiente').eq('valor', valor).limit(1);
    if (ya?.[0]?.url) return ya[0].url as string;
    const ref = referencia('LOTE'), descripcion = `Cuota lote ${v.lote}`;
    const url = await crearEnlace(pasarela, llave, { referencia: ref, valor, descripcion, notificacion: pasarela === 'mercadopago' ? `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/api/pagos/mercadopago?n=${negocioId}` : undefined });
    const { error } = await sb.from('cobros_chat').insert({ negocio_id: negocioId, contacto_id: v.contacto_id, pasarela, referencia: ref, valor, descripcion, url, venta_lote_id: v.id, estado: 'pendiente' });
    if (error) throw new Error(error.message); // sin este registro el pago no se podría reconocer
    return url;
  }
}
