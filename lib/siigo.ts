// Facturación electrónica con Siigo (API oficial). Cada negocio usa su propia cuenta y licencia de Siigo.
// Auth: POST /auth con usuario y llave de acceso; luego Bearer + encabezado Partner-Id en cada llamada.
// IMPORTANTE: probar primero con la cuenta de pruebas de Siigo; los id de documentos, impuestos y formas de pago son de cada cuenta.
const BASE = () => process.env.SIIGO_URL || 'https://api.siigo.com';
const PARTNER = () => process.env.SIIGO_PARTNER_ID || 'nbc-agente';

import { createHash } from 'node:crypto';
import { abrir } from './cifrado.ts';

export type ConfigSiigo = { usuario: string; llave: string; documento_factura: number | null; documento_recibo: number | null; documento_nota: number | null; documento_soporte: number | null; impuesto_iva: number | null; forma_pago: number | null; vendedor: number | null };
export type Item = { codigo: string; descripcion: string; cantidad: number; precio: number; iva: boolean };
export type Documento = { tipo: 'factura' | 'recibo' | 'anticipo' | 'nota_credito' | 'documento_soporte'; tercero_documento: string; tercero_nombre: string; tercero_correo?: string | null; items: Item[]; total: number; observaciones?: string; factura_siigo_id?: string | null };

// La llave hace parte de la clave: con solo el usuario, otra empresa con una llave falsa usaría la sesión de la primera
const claveDe = (c: ConfigSiigo) => createHash('sha256').update(JSON.stringify([c.usuario, abrir(c.llave)])).digest('hex');
const tokens = new Map<string, { token: string; vence: number }>();

async function token(c: ConfigSiigo) {
  const clave = claveDe(c), ya = tokens.get(clave);
  if (ya && ya.vence > Date.now()) return ya.token;
  const r = await fetch(`${BASE()}/auth`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Partner-Id': PARTNER() }, body: JSON.stringify({ username: c.usuario, access_key: abrir(c.llave) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Siigo no aceptó el usuario o la llave (${r.status})`);
  tokens.set(clave, { token: j.access_token, vence: Date.now() + (Number(j.expires_in ?? 86400) - 600) * 1000 });
  return j.access_token as string;
}

const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

/** Arma el cuerpo de cada documento según la API de Siigo. Pura: se puede probar sola. */
export function cuerpo(c: ConfigSiigo, d: Documento) {
  const items = d.items.map((i) => ({ code: i.codigo, description: i.descripcion, quantity: i.cantidad, price: i.precio, ...(i.iva && c.impuesto_iva ? { taxes: [{ id: c.impuesto_iva }] } : {}) }));
  const pago = [{ id: c.forma_pago, value: d.total, due_date: hoy() }];
  switch (d.tipo) {
    case 'factura': return { ruta: '/v1/invoices', body: { document: { id: c.documento_factura }, date: hoy(), customer: { identification: d.tercero_documento, branch_office: 0 }, seller: c.vendedor, items, payments: pago, observations: d.observaciones, stamp: { send: true }, mail: { send: !!d.tercero_correo } } };
    case 'nota_credito': return { ruta: '/v1/credit-notes', body: { document: { id: c.documento_nota }, date: hoy(), invoice: d.factura_siigo_id, customer: { identification: d.tercero_documento, branch_office: 0 }, items, payments: pago, observations: d.observaciones } };
    case 'recibo': case 'anticipo': return { ruta: '/v1/vouchers', body: { document: { id: c.documento_recibo }, date: hoy(), type: d.tipo === 'anticipo' ? 'AdvancePayment' : 'Detailed', customer: { identification: d.tercero_documento, branch_office: 0 }, payment: { id: c.forma_pago, value: d.total }, observations: d.observaciones } };
    case 'documento_soporte': return { ruta: '/v1/purchases', body: { document: { id: c.documento_soporte }, date: hoy(), supplier: { identification: d.tercero_documento, branch_office: 0 }, items: items.map((i) => ({ type: 'Product', ...i })), payments: pago, observations: d.observaciones } };
  }
}

/** Envía el documento a Siigo. Devuelve id, número y CUFE si Siigo los entrega. */
export async function enviar(c: ConfigSiigo, d: Documento) {
  const { ruta, body } = cuerpo(c, d);
  const r = await fetch(`${BASE()}${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Partner-Id': PARTNER(), Authorization: `Bearer ${await token(c)}` }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j?.Errors ?? []).map((e: { Message?: string }) => e.Message).join(' · ') || `Siigo respondió ${r.status}`);
  return { id: String(j.id ?? ''), numero: j.name ?? (j.number ? String(j.number) : null), cufe: j.stamp?.cufe ?? j.cufe ?? null, estado: j.stamp?.status ?? null };
}

/** Lee un valor en pesos: el punto separa miles y la coma, decimales ($50.000,50). */
const aNumero = (v: string | undefined) => Number(String(v ?? '').replace(/[^\d,]/g, '').replace(',', '.')) || 0;

/** Líneas "código | descripción | cantidad | precio | iva" a ítems. */
export function leerItems(texto: string): Item[] {
  return texto.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p.length >= 4 && p[1])
    .map(([codigo, descripcion, cantidad, precio, iva]) => ({ codigo, descripcion, cantidad: Number(cantidad) || 1, precio: aNumero(precio), iva: /^(s|si|sí|1|x)$/i.test(iva ?? '') }));
}
export const totalItems = (items: Item[], tarifa = 0.19) => Math.round(items.reduce((s, i) => s + i.cantidad * i.precio * (i.iva ? 1 + tarifa : 1), 0));
