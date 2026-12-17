// Pagos confirmados por las pasarelas: cobros del chat (al cliente final) y facturas de NBC (a los negocios).
import { admin } from './supabase';
import { registrarVenta, canalDeContacto, alertar } from './procesar';
import { pesos } from './planes';

type SB = ReturnType<typeof admin>;

/** Busca el cobro por la referencia o por el enlace, y lo marca pagado una sola vez. */
export async function pagoConfirmado(sb: SB, buscar: { referencia?: string; url?: string; enlace?: string }, valor?: number) {
  // 1. Cobro hecho por el agente en el chat
  let q = sb.from('cobros_chat').select('id, negocio_id, contacto_id, valor, descripcion, estado, contacto:contactos(wa_id, canal, nombre)');
  q = buscar.referencia ? q.eq('referencia', buscar.referencia) : buscar.enlace ? q.like('url', `%${buscar.enlace}%`) : q.eq('url', buscar.url!);
  const { data: c } = await q.maybeSingle();
  if (c) {
    if (c.estado === 'pagado') return 'repetido';
    await sb.from('cobros_chat').update({ estado: 'pagado', pagado_at: new Date().toISOString() }).eq('id', c.id);
    await registrarVenta(sb, c.negocio_id, c.contacto_id, valor ?? Number(c.valor), 'agente');
    const k = c.contacto as unknown as { wa_id: string; canal: 'whatsapp' | 'instagram' | 'messenger'; nombre: string | null };
    const canal = await canalDeContacto(sb, c.negocio_id, k.canal);
    const texto = `¡Recibimos tu pago de ${pesos(valor ?? Number(c.valor))}! Gracias por tu compra 🙌`;
    if (canal) {
      const id = await canal.texto(k.wa_id, texto).catch(() => undefined);
      await sb.from('mensajes').insert({ negocio_id: c.negocio_id, contacto_id: c.contacto_id, direccion: 'saliente', autor: 'sistema', texto, wa_message_id: id ?? null });
    }
    const { data: n } = await sb.from('negocios').select('id, humano_whatsapp, wa_token, phone_number_id').eq('id', c.negocio_id).single();
    if (n) await alertar(sb, n, 'venta', `Pago recibido: ${pesos(valor ?? Number(c.valor))} de ${k.nombre ?? 'un cliente'}${c.descripcion ? ` (${c.descripcion})` : ''}.`);
    return 'cobro';
  }
  // 2. Factura de NBC a uno de sus negocios
  let f = sb.from('facturas_nbc').select('id, negocio_id, estado');
  f = buscar.referencia ? f.eq('referencia', buscar.referencia) : buscar.enlace ? f.like('url', `%${buscar.enlace}%`) : f.eq('url', buscar.url!);
  const { data: fa } = await f.maybeSingle();
  if (fa) {
    if (fa.estado === 'pagada') return 'repetido';
    await sb.from('facturas_nbc').update({ estado: 'pagada', pagada_at: new Date().toISOString() }).eq('id', fa.id);
    // Si estaba pausado por cartera y ya no debe nada, se reactiva
    const { count } = await sb.from('facturas_nbc').select('id', { count: 'exact', head: true }).eq('negocio_id', fa.negocio_id).in('estado', ['pendiente', 'vencida']).lt('vence', new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10));
    if (!count) await sb.from('negocios').update({ pausado_por_cartera: false }).eq('id', fa.negocio_id);
    return 'factura';
  }
  return 'no_encontrado';
}
