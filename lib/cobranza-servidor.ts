// Recordatorios de pago: envío por WhatsApp con plantilla aprobada y enlace de pago si el negocio lo tiene.
import { admin } from './supabase';
import { crearEnlace, referencia, type Pasarela } from './pagos';
import { enviarPlantilla } from './whatsapp';
import { hoyBogota } from './lotes';
import { pesos } from './planes';
import { CONFIG_BASE, unaLinea, type ConfigCobranza, type Pendiente } from './cobranza';

type SB = ReturnType<typeof admin>;
export type Negocio = { id: string; estado: string; pausado_por_cartera: boolean; phone_number_id: string | null; wa_token: string | null; pasarela: string | null; pasarela_llave: string | null };
export type FilaPago = Pendiente & { id: string; negocio_id: string; contacto_id: string; concepto: string; valor: number | string };

export async function configCobranza(sb: SB, negocioId: string): Promise<ConfigCobranza> {
  const { data } = await sb.from('cobranza_config').select('plantilla, como_pagar, dias_antes, cada_dias, max_vencidos').eq('negocio_id', negocioId).maybeSingle();
  return data ? (data as ConfigCobranza) : CONFIG_BASE;
}

/** Negocio con sus llaves (solo en el servidor). null si está pausado. */
export async function negocioCobranza(sb: SB, negocioId: string): Promise<Negocio | null> {
  const { data: n } = await sb.from('negocios').select('id, estado, pausado_por_cartera, phone_number_id, wa_token, pasarela, pasarela_llave').eq('id', negocioId).maybeSingle();
  return n && n.estado !== 'pausado' && !n.pausado_por_cartera ? (n as Negocio) : null;
}

/** Envía un recordatorio. Devuelve el motivo si no se pudo enviar por configuración. */
export async function enviarRecordatorio(sb: SB, n: Negocio, cfg: ConfigCobranza, conPagos: boolean, p: FilaPago): Promise<string | null> {
  if (!n.phone_number_id || !n.wa_token) return 'Primero conecta WhatsApp.';
  if (!cfg.plantilla) return 'Falta el nombre de la plantilla aprobada en Meta.';
  const { data: k } = await sb.from('contactos').select('nombre, wa_id, canal').eq('id', p.contacto_id).eq('negocio_id', n.id).maybeSingle();
  if (k?.canal !== 'whatsapp') return 'Ese cliente no tiene WhatsApp.';
  const valor = Number(p.valor), vencido = p.vence < hoyBogota();
  const enlace = conPagos && n.pasarela && n.pasarela_llave
    ? await enlacePago(sb, n.id, n.pasarela as Pasarela, n.pasarela_llave, p, valor).catch((e) => { console.error('[cobranza enlace]', p.id, e); return null; }) : null;
  const wid = await enviarPlantilla({ phoneNumberId: n.phone_number_id, token: n.wa_token }, k.wa_id, cfg.plantilla,
    [k.nombre?.split(' ')[0] || 'cliente', pesos(valor), unaLinea(p.concepto), p.vence, enlace ?? (unaLinea(cfg.como_pagar ?? '') || 'los medios de pago de siempre')]);
  const ahora = new Date().toISOString();
  await sb.from('pagos_pendientes').update(vencido ? { aviso_vencido_at: ahora, avisos_vencido: p.avisos_vencido + 1 } : { aviso_previo_at: ahora }).eq('id', p.id);
  await sb.from('mensajes').insert({ negocio_id: n.id, contacto_id: p.contacto_id, direccion: 'saliente', autor: 'sistema', wa_message_id: wid ?? null,
    texto: `[plantilla ${cfg.plantilla}] ${p.concepto}: ${pesos(valor)}, ${vencido ? 'venció' : 'vence'} el ${p.vence}${enlace ? ` · ${enlace}` : ''}` });
  return null;
}

/** Enlace de pago del pendiente. Se reutiliza el que ya se envió. */
async function enlacePago(sb: SB, negocioId: string, pasarela: Pasarela, llave: string, p: FilaPago, valor: number) {
  const { data: ya } = await sb.from('cobros_chat').select('url').eq('negocio_id', negocioId).eq('pago_pendiente_id', p.id).eq('pasarela', pasarela).eq('estado', 'pendiente').limit(1);
  if (ya?.[0]?.url) return ya[0].url as string;
  const ref = referencia('REC');
  const url = await crearEnlace(pasarela, llave, { referencia: ref, valor, descripcion: p.concepto, notificacion: pasarela === 'mercadopago' ? `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/api/pagos/mercadopago?n=${negocioId}` : undefined });
  const { error } = await sb.from('cobros_chat').insert({ negocio_id: negocioId, contacto_id: p.contacto_id, pasarela, referencia: ref, valor, descripcion: p.concepto, url, pago_pendiente_id: p.id, estado: 'pendiente' });
  if (error) { console.error('[cobranza]', error.message); throw new Error('No se pudo registrar el cobro'); } // sin este registro el pago no se podría reconocer
  return url;
}
