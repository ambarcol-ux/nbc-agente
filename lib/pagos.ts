// Enlace de pago dentro del chat: Wompi, Bold o Mercado Pago (las llaves son del negocio).
import crypto from 'node:crypto';
import { abrir } from './cifrado.ts';

export type Pasarela = 'wompi' | 'bold' | 'mercadopago';
export type Enlace = { referencia: string; valor: number; descripcion: string; redirect?: string; notificacion?: string };

export async function crearEnlace(pasarela: Pasarela, guardada: string, e: Enlace): Promise<string> {
  const llave = abrir(guardada);
  if (pasarela === 'wompi') {
    const base = llave.startsWith('prv_test') ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
    const r = await fetch(`${base}/payment_links`, { method: 'POST', headers: { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: e.descripcion.slice(0, 60), description: e.descripcion, single_use: true, collect_shipping: false, currency: 'COP', amount_in_cents: Math.round(e.valor * 100), sku: e.referencia, redirect_url: e.redirect }) });
    const j = await r.json();
    if (!r.ok) throw new Error(`Wompi: ${JSON.stringify(j.error ?? j)}`);
    return `https://checkout.wompi.co/l/${j.data.id}`;
  }
  if (pasarela === 'bold') {
    const r = await fetch('https://integrations.api.bold.co/online/link/v1', { method: 'POST', headers: { Authorization: `x-api-key ${llave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount_type: 'CLOSE', amount: { currency: 'COP', total_amount: Math.round(e.valor), tip_amount: 0, taxes: [] }, description: `${e.descripcion} · ${e.referencia}`.slice(0, 100), callback_url: e.redirect }) });
    const j = await r.json();
    if (!r.ok || !j.payload?.url) throw new Error(`Bold: ${JSON.stringify(j.errors ?? j)}`);
    return j.payload.url as string;
  }
  const r = await fetch('https://api.mercadopago.com/checkout/preferences', { method: 'POST', headers: { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ title: e.descripcion, quantity: 1, unit_price: e.valor, currency_id: 'COP' }], external_reference: e.referencia, notification_url: e.notificacion, back_urls: e.redirect ? { success: e.redirect } : undefined }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Mercado Pago: ${j.message ?? r.status}`);
  return j.init_point as string;
}

/** Firma de eventos de Wompi: SHA256 de los valores de signature.properties + timestamp + secreto de eventos. */
export function firmaWompiValida(evento: { data: Record<string, unknown>; signature?: { properties: string[]; checksum: string }; timestamp: number }, secreto: string) {
  if (!evento?.signature || !Array.isArray(evento.signature.properties) || !evento.data) return false;
  const valor = (ruta: string) => ruta.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], evento.data);
  const cadena = evento.signature.properties.map((p) => String(valor(p) ?? '')).join('') + evento.timestamp + secreto;
  const a = Buffer.from(crypto.createHash('sha256').update(cadena).digest('hex').toUpperCase());
  const b = Buffer.from(String(evento.signature.checksum ?? '').toUpperCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function pagoMercadoPago(llave: string, id: string) {
  const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${abrir(llave)}` } });
  if (!r.ok) return null;
  const j = await r.json();
  return { estado: j.status as string, referencia: j.external_reference as string, valor: Number(j.transaction_amount) };
}

export const referencia = (prefijo: string) => `${prefijo}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`.toUpperCase();

/** El valor pagado alcanza el cobrado (se tolera 1 peso por redondeo). Sin valor no se confirma. */
export const valorAlcanza = (pagado: number | undefined, cobrado: number) => typeof pagado === 'number' && Number.isFinite(pagado) && pagado + 1 >= cobrado;
