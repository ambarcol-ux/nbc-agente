import { revalidatePath } from 'next/cache';
import { conModulo } from '@/lib/api';
import { guardia } from '@/lib/guardia';
import { admin } from '@/lib/supabase';
import { enviar, leerItems, totalItems, type ConfigSiigo, type Documento, type Item } from '@/lib/siigo';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/facturacion`;
const TIPOS: Record<string, string> = { factura: 'Factura electrónica', recibo: 'Recibo de caja', anticipo: 'Anticipo', nota_credito: 'Nota crédito', documento_soporte: 'Documento soporte' };
const num = (f: FormData, k: string) => (f.get(k) ? Number(f.get(k)) : null);

async function guardarConfig(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p) return;
  const sb = admin(); // las credenciales solo las ve el servidor
  const { data: ya } = await sb.from('siigo_config').select('llave').eq('negocio_id', negocioId).maybeSingle();
  const llave = String(f.get('llave') || '').trim() || ya?.llave;
  if (!llave) return;
  const fila = { negocio_id: negocioId, usuario: String(f.get('usuario') || '').trim(), llave, documento_factura: num(f, 'documento_factura'), documento_recibo: num(f, 'documento_recibo'), documento_nota: num(f, 'documento_nota'), documento_soporte: num(f, 'documento_soporte'), impuesto_iva: num(f, 'impuesto_iva'), forma_pago: num(f, 'forma_pago'), vendedor: num(f, 'vendedor'), updated_at: new Date().toISOString() };
  if (ya) await sb.from('siigo_config').update(fila).eq('negocio_id', negocioId); else await sb.from('siigo_config').insert(fila);
  revalidatePath(ruta(negocioId));
}

async function crear(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p) return;
  const items = leerItems(String(f.get('items') || ''));
  const tipo = String(f.get('tipo'));
  const total = ['recibo', 'anticipo'].includes(tipo) ? Number(f.get('valor')) || 0 : totalItems(items);
  if (!TIPOS[tipo] || total <= 0) return;
  await p.sb.from('documentos_electronicos').insert({ negocio_id: negocioId, tipo, items, total, tercero_nombre: String(f.get('tercero_nombre')), tercero_documento: String(f.get('tercero_documento')), tercero_correo: String(f.get('tercero_correo') || '') || null, referencia_id: String(f.get('referencia_id') || '') || null, contrato_id: String(f.get('contrato_id') || '') || null });
  revalidatePath(ruta(negocioId));
}

async function enviarSiigo(negocioId: string, docId: string) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p) return;
  const { data: d } = await p.sb.from('documentos_electronicos').select('*').eq('id', docId).eq('negocio_id', negocioId).single();
  const { data: c } = await admin().from('siigo_config').select('*').eq('negocio_id', negocioId).maybeSingle();
  if (!d || !c || !['borrador', 'error'].includes(d.estado)) return;
  const { data: ref } = d.referencia_id ? await p.sb.from('documentos_electronicos').select('siigo_id').eq('id', d.referencia_id).maybeSingle() : { data: null };
  try {
    const r = await enviar(c as ConfigSiigo, { tipo: d.tipo, tercero_documento: d.tercero_documento, tercero_nombre: d.tercero_nombre, tercero_correo: d.tercero_correo, items: d.items as Item[], total: Number(d.total), factura_siigo_id: ref?.siigo_id } as Documento);
    await p.sb.from('documentos_electronicos').update({ estado: r.estado === 'Rejected' ? 'rechazado' : r.cufe ? 'aceptado' : 'enviado', siigo_id: r.id, numero: r.numero, cufe: r.cufe, error: null, enviado_at: new Date().toISOString() }).eq('id', docId);
  } catch (e) {
    await p.sb.from('documentos_electronicos').update({ estado: 'error', error: (e as Error).message.slice(0, 500) }).eq('id', docId);
  }
  revalidatePath(ruta(negocioId));
}

// Factura, recibos, anticipos, nota crédito y documento soporte con la cuenta de Siigo del negocio
export default async function Facturacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, activo } = await guardia(id, 'facturacion');
  if (!activo) return <SinModulo negocioId={id} modulo="facturacion" />;
  const [{ data: cfg }, { data: docs }] = await Promise.all([
    admin().from('siigo_config').select('usuario, documento_factura, documento_recibo, documento_nota, documento_soporte, impuesto_iva, forma_pago, vendedor').eq('negocio_id', id).maybeSingle(),
    sb.from('documentos_electronicos').select('*').eq('negocio_id', id).order('created_at', { ascending: false }).limit(100),
  ]);
  const facturas = (docs ?? []).filter((d) => d.tipo === 'factura' && d.siigo_id);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Facturación electrónica (Siigo)</h1>
      <p className="max-w-3xl text-sm text-suave">Los documentos salen desde tu propia cuenta de Siigo, que valida ante la DIAN. Tu licencia de Siigo la pagas tú. {!cfg && 'Primero conecta tu cuenta abajo.'}</p>
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[720px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Documento</th><th>Tercero</th><th>Total</th><th>Estado</th><th>Número / CUFE</th><th /></tr></thead>
          <tbody>{(docs ?? []).map((d) => (
            <tr key={d.id} className="border-t border-borde align-top"><td className="py-2">{TIPOS[d.tipo]}<p className="text-xs text-suave">{new Date(d.created_at).toLocaleDateString('es-CO')}</p></td><td>{d.tercero_nombre}<p className="text-xs text-suave">{d.tercero_documento}</p></td><td>{pesos(Number(d.total))}</td>
              <td><span className={`chip ${d.estado === 'error' || d.estado === 'rechazado' ? 'text-red-500' : ''}`}>{d.estado}</span>{d.error && <p className="max-w-56 text-xs text-red-500">{d.error}</p>}</td>
              <td className="text-xs">{d.numero}{d.cufe && <p className="max-w-40 truncate text-suave" title={d.cufe}>{d.cufe}</p>}</td>
              <td>{cfg && ['borrador', 'error'].includes(d.estado) && <form action={enviarSiigo.bind(null, id, d.id)}><button className="boton boton-primario py-1 text-xs">Enviar a Siigo</button></form>}</td></tr>))}</tbody></table>
        {!docs?.length && <p className="text-sm text-suave">Aún no hay documentos.</p>}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={crear.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Documento nuevo</h2>
          <label><span className="etiqueta">Tipo</span><select name="tipo" className="campo">{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span className="etiqueta">Nota crédito de la factura</span><select name="referencia_id" className="campo"><option value="">—</option>{facturas.map((f) => <option key={f.id} value={f.id}>{f.numero ?? f.siigo_id} · {f.tercero_nombre}</option>)}</select></label>
          <label><span className="etiqueta">Cliente o proveedor</span><input name="tercero_nombre" required className="campo" /></label>
          <label><span className="etiqueta">NIT o cédula (sin dígito de verificación)</span><input name="tercero_documento" required className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">Correo para enviarle la factura</span><input name="tercero_correo" type="email" className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">Ítems: código | descripción | cantidad | precio sin IVA | iva (sí/no). Uno por línea</span><textarea name="items" rows={4} className="campo font-mono text-xs" placeholder={'VG-08 | Alquiler vestido de gala | 1 | 250000 | sí\nARR | Arreglo de bota | 1 | 30000 | no'} /></label>
          <label><span className="etiqueta">Valor (solo recibos y anticipos)</span><input name="valor" type="number" min={0} className="campo" /></label>
          <div className="flex items-end"><button className="boton boton-primario">Crear borrador</button></div>
        </form>
        <form action={guardarConfig.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Cuenta de Siigo {cfg && <span className="chip ml-2">Conectada</span>}</h2>
          <p className="text-xs text-suave sm:col-span-2">En Siigo Nube: Alianzas → Mi credencial de API. Los números de cada documento, del IVA, de la forma de pago y del vendedor los da tu Siigo (te ayudamos en la implementación).</p>
          <label><span className="etiqueta">Usuario de la API</span><input name="usuario" defaultValue={cfg?.usuario ?? ''} required className="campo" /></label>
          <label><span className="etiqueta">Llave de acceso {cfg ? '(guardada)' : ''}</span><input name="llave" type="password" autoComplete="off" className="campo" /></label>
          {([['documento_factura', 'Id tipo factura'], ['documento_recibo', 'Id recibo de caja'], ['documento_nota', 'Id nota crédito'], ['documento_soporte', 'Id documento soporte'], ['impuesto_iva', 'Id IVA 19 %'], ['forma_pago', 'Id forma de pago'], ['vendedor', 'Id vendedor']] as const).map(([k, t]) => (
            <label key={k}><span className="etiqueta">{t}</span><input name={k} type="number" defaultValue={cfg?.[k] ?? ''} className="campo" /></label>
          ))}
          <button className="boton boton-linea">Guardar</button>
        </form>
      </div>
    </div>
  );
}
