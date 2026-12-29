// Facturación electrónica con MATIAS API (docs.matias-api.com). La cuenta la configura el equipo de la plataforma por cada negocio.
// Armado con su documentación pública; falta probarlo en su ambiente de pruebas con una cuenta real antes de facturar.
// El número se toma antes de enviar (matias_tomar_numero) y un reintento usa el mismo: si la DIAN ya la tenía, MATIAS devuelve esa misma factura.
import type { Item } from './siigo.ts';

const PRUEBAS = 'https://sandbox-api.matias-api.com/api/ubl2.1';
/** La dirección de producción la entrega MATIAS al contratar: va en MATIAS_URL. */
const base = (ambiente: string) => (ambiente === 'produccion' ? (process.env.MATIAS_URL ?? '').replace(/\/$/, '') : PRUEBAS);

export type CuentaMatias = { ambiente: string; token: string; empresa_uuid: string | null };
export type DocMatias = {
  tipo: 'factura' | 'nota_credito'; resolucion: string; prefijo: string; consecutivo: number;
  tercero_tipo: 'cedula' | 'nit'; tercero_documento: string; tercero_nombre: string; tercero_correo: string;
  items: Item[]; observaciones?: string | null;
  /** Factura que corrige la nota crédito */
  factura?: { numero: string; fecha: string; cufe: string } | null;
};
export type Resultado = { estado: 'aceptado' | 'rechazado' | 'por_confirmar' | 'error'; cufe: string | null; pdf: string | null; qr: string | null; error: string | null };

const dos = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const txt = (v: number) => dos(v).toFixed(2);
const IVA = 19;

/** Base, IVA y total. El IVA se redondea por línea para que las líneas sumen exactamente el total. */
export function totales(items: Item[]) {
  const lineas = items.map((i) => { const b = dos(i.cantidad * i.precio); return { ...i, base: b, impuesto: i.iva ? dos(b * IVA / 100) : 0 }; });
  const subtotal = dos(lineas.reduce((s, l) => s + l.base, 0)), iva = dos(lineas.reduce((s, l) => s + l.impuesto, 0));
  return { lineas, subtotal, gravado: dos(lineas.filter((l) => l.iva).reduce((s, l) => s + l.base, 0)), iva, total: dos(subtotal + iva) };
}

/** Arma el envío según la documentación de MATIAS. Pura: se puede probar sola. */
export function cuerpo(d: DocMatias) {
  const t = totales(d.items), nota = d.tipo === 'nota_credito', nit = d.tercero_tipo === 'nit';
  if (nota && !d.factura) throw new Error('La nota crédito necesita una factura aceptada por la DIAN');
  const impuesto = (b: number, v: number) => [{ tax_id: '1', tax_amount: v, taxable_amount: b, percent: IVA }];
  return {
    ruta: nota ? '/notes/credit' : '/invoice',
    body: {
      resolution_number: d.resolucion, prefix: d.prefijo, document_number: String(d.consecutivo),
      operation_type_id: nota ? 12 : 1, type_document_id: nota ? 5 : 7,
      graphic_representation: 1, send_email: 1, ...(d.observaciones ? { notes: d.observaciones } : {}),
      ...(nota ? { discrepancy_response: { reference_id: d.factura!.numero, response_id: '2' }, billing_reference: { number: d.factura!.numero, date: d.factura!.fecha, uuid: d.factura!.cufe } } : {}),
      payments: [{ payment_method_id: 1, means_payment_id: 10, value_paid: txt(t.total) }],
      customer: { identity_document_id: nit ? '3' : '1', type_organization_id: nit ? 1 : 2, tax_regime_id: 2, tax_level_id: 5, company_name: d.tercero_nombre, dni: d.tercero_documento.replace(/\D/g, ''), email: d.tercero_correo },
      lines: t.lineas.map((l) => ({
        invoiced_quantity: String(l.cantidad), quantity_units_id: '1093', line_extension_amount: txt(l.base), free_of_charge_indicator: false,
        description: l.descripcion, code: l.codigo || 'SERV', type_item_identifications_id: '4', reference_price_id: '1', price_amount: txt(l.precio), base_quantity: String(l.cantidad),
        ...(l.iva ? { tax_totals: impuesto(l.base, l.impuesto) } : {}),
      })),
      legal_monetary_totals: { line_extension_amount: txt(t.subtotal), tax_exclusive_amount: txt(t.gravado), tax_inclusive_amount: txt(t.total), payable_amount: t.total },
      ...(t.iva > 0 ? { tax_totals: impuesto(t.gravado, t.iva) } : {}),
    },
  };
}

type Resp = { success?: boolean; message?: string; code?: string; errors?: Record<string, string[]>; XmlDocumentKey?: string;
  response?: { IsValid?: string | boolean; StatusCode?: string; StatusDescription?: string; XmlDocumentKey?: string; ErrorMessage?: { string?: string[] | string } }; pdf?: { url?: string } | null; qr?: { qrDian?: string } | null };
const https = (u: string | undefined) => (u?.startsWith('https://') ? u : null);

/** Lee la respuesta. Ante la duda queda "por confirmar", nunca como error: así nadie crea una factura nueva por la misma venta. */
export function leerRespuesta(status: number, j: Resp): Resultado {
  const r = { cufe: j.XmlDocumentKey ?? j.response?.XmlDocumentKey ?? null, pdf: https(j.pdf?.url), qr: https(j.qr?.qrDian), error: null as string | null };
  if (status >= 500 || status === 408 || j.code === 'DOCUMENT_POSSIBLY_SENT') return { ...r, estado: 'por_confirmar', error: 'MATIAS no confirmó si la DIAN la recibió. Toca Reintentar: usa el mismo número y no la duplica.' };
  if (status >= 400) return { ...r, estado: 'error', error: (Object.values(j.errors ?? {}).flat().join(' · ') || j.message || `MATIAS respondió ${status}`).slice(0, 500) };
  const dian = j.response, valida = String(dian?.IsValid) === 'true';
  if (valida && r.cufe) return { ...r, estado: 'aceptado' };
  if (dian?.IsValid !== undefined && !valida && dian.StatusCode !== '98') return { ...r, estado: 'rechazado', error: ([dian.ErrorMessage?.string ?? []].flat().join(' · ') || dian.StatusDescription || 'La DIAN la rechazó').slice(0, 500) };
  return { ...r, estado: 'por_confirmar', error: 'La DIAN todavía la está procesando. Reintenta en unos minutos.' };
}

export const listo = (ambiente: string) => !!base(ambiente);

export async function enviarMatias(c: CuentaMatias, d: DocMatias): Promise<Resultado> {
  const { ruta, body } = cuerpo(d);
  const url = `${base(c.ambiente)}${ruta}${c.empresa_uuid ? `?client_uuid=${encodeURIComponent(c.empresa_uuid)}` : ''}`;
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${c.token}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
  } catch (e) { console.error('[matias]', e); return leerRespuesta(504, {}); }
  const j = (await r.json().catch(() => null)) as Resp | null;
  return leerRespuesta(j ? r.status : 502, j ?? {});
}
