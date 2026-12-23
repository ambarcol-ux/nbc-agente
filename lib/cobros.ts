// Pagos confirmados por las pasarelas: cobros del chat (al cliente final) y facturas de NBC (a los negocios).
import { admin } from './supabase';
import { registrarVenta, canalDeContacto, alertar } from './procesar';
import type { TipoCanal } from './canales';
import { pesos } from './planes';
import { valorAlcanza } from './pagos';
import { modulosNegocio } from './api';
import { registrarPago } from './lotes-servidor';

type SB = ReturnType<typeof admin>;

/** Quién firmó el aviso: las llaves de un negocio (solo sus cobros del chat) o las de NBC (solo sus facturas). */
export type Ambito = { negocioId: string } | 'nbc';

/** Escapa los comodines de LIKE para buscar el enlace tal cual. */
const literal = (t: string) => t.replace(/[\\%_]/g, (x) => `\\${x}`);


/**
 * Busca el cobro por la referencia o por el enlace, y lo marca pagado una sola vez.
 * Un aviso firmado con las llaves de un negocio solo puede pagar cobros de ese negocio: así nadie
 * con su propia cuenta de pasarela puede dar por pagada una factura de NBC ni un cobro de otro negocio.
 */
export async function pagoConfirmado(sb: SB, ambito: Ambito, buscar: { referencia?: string; url?: string; enlace?: string }, valor?: number) {
  if (!buscar.referencia && !buscar.url && !buscar.enlace) return 'no_encontrado';
  // 1. Cobro hecho por el agente en el chat (llaves del negocio)
  if (ambito !== 'nbc') {
  let q = sb.from('cobros_chat').select('*, contacto:contactos(wa_id, canal, nombre)').eq('negocio_id', ambito.negocioId);
  q = buscar.referencia ? q.eq('referencia', buscar.referencia) : buscar.enlace ? q.like('url', `%${literal(buscar.enlace)}%`) : q.eq('url', buscar.url!);
  const { data: c } = await q.maybeSingle();
  if (c) {
    if (c.estado === 'pagado') return 'repetido';
    if (!valorAlcanza(valor, Number(c.valor))) return 'valor_incompleto';
    await sb.from('cobros_chat').update({ estado: 'pagado', pagado_at: new Date().toISOString() }).eq('id', c.id);
    const { data: n } = await sb.from('negocios').select('id, plan, humano_whatsapp, wa_token, phone_number_id').eq('id', c.negocio_id).single();
    if (c.venta_lote_id) {
      // Cuota de un lote: es un abono de su promesa, no una venta nueva. Si no se puede aplicar (ya estaba pagada, por ejemplo), lo revisa una persona
      try { await registrarPago(sb, c.negocio_id, await modulosNegocio(sb, c.negocio_id, n?.plan ?? 'responde'), c.venta_lote_id, { valor: Number(c.valor), metodo: 'otro', nota: `Enlace de pago ${c.referencia}`, origen: 'cobro_chat' }); }
      catch (e) { console.error('[pago lote]', c.id, e); if (n) await alertar(sb, n, 'humano', `Entró un pago de ${pesos(Number(c.valor))} por enlace (${c.referencia}) y no se pudo aplicar a la cuota: ${(e as Error).message}`); }
    } else if (c.pago_pendiente_id) {
      // Recordatorio de pago: salda el pendiente, no es una venta nueva. Si ya estaba pagado o anulado, lo revisa una persona
      const { data: p } = await sb.from('pagos_pendientes').update({ estado: 'pagado', pagado_at: new Date().toISOString() }).eq('id', c.pago_pendiente_id).eq('negocio_id', c.negocio_id).eq('estado', 'pendiente').select('id');
      if (!p?.length && n) await alertar(sb, n, 'humano', `Entró un pago de ${pesos(Number(c.valor))} por enlace (${c.referencia}), pero ese pendiente ya estaba pagado o anulado.`);
    } else await registrarVenta(sb, c.negocio_id, c.contacto_id, valor ?? Number(c.valor), 'agente');
    const k = c.contacto as unknown as { wa_id: string; canal: TipoCanal; nombre: string | null };
    const canal = await canalDeContacto(sb, c.negocio_id, k.canal);
    const texto = `¡Recibimos tu pago de ${pesos(valor ?? Number(c.valor))}! ${c.venta_lote_id || c.pago_pendiente_id ? 'Gracias por tu pago' : 'Gracias por tu compra'} 🙌`;
    if (canal) {
      const id = await canal.texto(k.wa_id, texto).catch(() => undefined);
      await sb.from('mensajes').insert({ negocio_id: c.negocio_id, contacto_id: c.contacto_id, direccion: 'saliente', autor: 'sistema', texto, wa_message_id: id ?? null });
    }
    if (n) await alertar(sb, n, 'venta', `Pago recibido: ${pesos(valor ?? Number(c.valor))} de ${k.nombre ?? 'un cliente'}${c.descripcion ? ` (${c.descripcion})` : ''}.`);
    return 'cobro';
  }
  return 'no_encontrado';
  }
  // 2. Factura de NBC a uno de sus negocios (solo con las llaves de NBC)
  let f = sb.from('facturas_nbc').select('id, negocio_id, estado, valor, iva');
  f = buscar.referencia ? f.eq('referencia', buscar.referencia) : buscar.enlace ? f.like('url', `%${literal(buscar.enlace)}%`) : f.eq('url', buscar.url!);
  const { data: fa } = await f.maybeSingle();
  if (fa) {
    if (fa.estado === 'pagada') return 'repetido';
    if (!valorAlcanza(valor, Number(fa.valor) + Number(fa.iva))) return 'valor_incompleto';
    await sb.from('facturas_nbc').update({ estado: 'pagada', pagada_at: new Date().toISOString() }).eq('id', fa.id);
    // Si estaba pausado por cartera y ya no debe nada, se reactiva
    const { count } = await sb.from('facturas_nbc').select('id', { count: 'exact', head: true }).eq('negocio_id', fa.negocio_id).in('estado', ['pendiente', 'vencida']).lt('vence', new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10));
    if (!count) await sb.from('negocios').update({ pausado_por_cartera: false }).eq('id', fa.negocio_id);
    return 'factura';
  }
  return 'no_encontrado';
}
