import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { conModulo, permisoDueno } from '@/lib/api';
import { guardia } from '@/lib/guardia';
import { admin, sesion } from '@/lib/supabase';
import { cifrar, descifrar } from '@/lib/cifrado';
import { DEMO } from '@/lib/demo';
import { enviarMatias, listo, totales } from '@/lib/matias';
import { esFecha, hoyBogota, diasEntre } from '@/lib/lotes';
import { enviar, leerItems, totalItems, type ConfigSiigo, type Documento, type Item } from '@/lib/siigo';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/facturacion`;
const TIPOS: Record<string, string> = { factura: 'Factura electrónica', recibo: 'Recibo de caja', anticipo: 'Anticipo', nota_credito: 'Nota crédito', documento_soporte: 'Documento soporte' };
const num = (f: FormData, k: string) => (f.get(k) ? Number(f.get(k)) : null);

async function guardarConfig(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p || !(await permisoDueno(negocioId))) return; // las llaves solo las cambia el dueño
  const sb = admin(); // las credenciales solo las ve el servidor
  const { data: ya } = await sb.from('siigo_config').select('llave').eq('negocio_id', negocioId).maybeSingle();
  const nueva = String(f.get('llave') || '').trim(), llave = nueva ? cifrar(nueva) : ya?.llave;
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
  await p.sb.from('documentos_electronicos').insert({ negocio_id: negocioId, tipo, items, total, tercero_nombre: String(f.get('tercero_nombre')), tercero_documento: String(f.get('tercero_documento')), tercero_correo: String(f.get('tercero_correo') || '') || null, tercero_tipo: f.get('tercero_tipo') === 'nit' ? 'nit' : 'cedula', referencia_id: String(f.get('referencia_id') || '') || null, contrato_id: String(f.get('contrato_id') || '') || null });
  revalidatePath(ruta(negocioId));
}

/** Cambia lo facturado mientras sea borrador o haya salido con error, por ejemplo para marcar el IVA. */
async function editar(negocioId: string, docId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p) return;
  const items = leerItems(String(f.get('items') || '')), total = totalItems(items);
  if (total <= 0) return;
  await p.sb.from('documentos_electronicos').update({ items, total, tercero_nombre: String(f.get('tercero_nombre') || '').trim(), tercero_documento: String(f.get('tercero_documento') || '').trim(), tercero_correo: String(f.get('tercero_correo') || '').trim() || null, tercero_tipo: f.get('tercero_tipo') === 'nit' ? 'nit' : 'cedula' })
    .eq('id', docId).eq('negocio_id', negocioId).in('estado', ['borrador', 'error', 'rechazado']).in('tipo', ['factura', 'nota_credito', 'documento_soporte']);
  revalidatePath(ruta(negocioId));
}

/** La cuenta de MATIAS, la resolución y el cupo los pone el equipo de la plataforma, no el negocio. */
async function guardarMatias(negocioId: string, f: FormData) {
  'use server';
  const s = await sesion();
  const p = s?.esAdmin ? await conModulo(negocioId, 'facturacion') : null;
  if (!p) return;
  const t = (k: string) => String(f.get(k) || '').trim() || null, n = (k: string) => Math.round(Number(f.get(k)) || 0), dia = (k: string) => (esFecha(String(f.get(k))) ? String(f.get(k)) : null);
  const sb = admin(), { data: ya } = await sb.from('matias_config').select('token').eq('negocio_id', negocioId).maybeSingle();
  const desde = n('desde'), hasta = n('hasta'), siguiente = n('siguiente') || desde;
  let error = !t('resolucion') || desde < 1 || hasta < desde || siguiente < desde ? 'Revisa la resolución y su rango de números' : '';
  if (!error) {
    const token = t('token');
    const fila = { negocio_id: negocioId, activo: f.get('activo') === 'on', ambiente: f.get('ambiente') === 'produccion' ? 'produccion' : 'pruebas', token: token ? cifrar(token) : ya?.token ?? null, token_vence: dia('token_vence'), empresa_uuid: t('empresa_uuid'), resolucion: t('resolucion'), prefijo: t('prefijo') ?? '', desde, hasta, siguiente,
      resolucion_vence: dia('resolucion_vence'), nota_resolucion: t('nota_resolucion'), nota_prefijo: t('nota_prefijo') ?? 'NC', nota_siguiente: Math.max(1, n('nota_siguiente')), certificado_vence: dia('certificado_vence'), cupo_mes: n('cupo_mes') || null, updated_at: new Date().toISOString() };
    const r = ya ? await sb.from('matias_config').update(fila).eq('negocio_id', negocioId) : await sb.from('matias_config').insert(fila);
    if (r.error) { console.error('[matias] ajustes', r.error); error = 'No se pudieron guardar los ajustes de MATIAS'; }
  }
  revalidatePath(ruta(negocioId));
  redirect(`${ruta(negocioId)}${error ? `?error=${encodeURIComponent(error)}` : ''}`);
}

async function enviarDian(negocioId: string, docId: string) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p) return;
  const sb = admin(), volver = (e: string): never => redirect(`${ruta(negocioId)}?error=${encodeURIComponent(e)}`);
  const [{ data: d }, { data: c }] = await Promise.all([
    sb.from('documentos_electronicos').select('*').eq('id', docId).eq('negocio_id', negocioId).maybeSingle(),
    sb.from('matias_config').select('*').eq('negocio_id', negocioId).maybeSingle(),
  ]);
  if (!d || !c?.activo) return volver('La facturación con MATIAS no está activa');
  if (DEMO) return volver('En la demo no se envían facturas a la DIAN');
  // Todo lo que puede fallar se revisa antes de gastar un número de la resolución
  const token = c.token ? descifrar(c.token) : process.env.MATIAS_TOKEN;
  if (!token || !listo(c.ambiente)) return volver('Falta terminar la conexión con MATIAS. Escríbenos por Soporte.');
  if (!d.tercero_correo) return volver('Falta el correo del cliente: la DIAN pide enviarle la factura');
  if (!(d.items as Item[]).length) return volver('El documento no tiene ítems');
  let factura: { numero: string; fecha: string; cufe: string } | null = null;
  if (d.tipo === 'nota_credito') {
    const { data: r } = d.referencia_id ? await sb.from('documentos_electronicos').select('numero, cufe, enviado_at, estado, proveedor').eq('id', d.referencia_id).eq('negocio_id', negocioId).maybeSingle() : { data: null };
    if (!r?.cufe || !r.numero || r.estado !== 'aceptado' || r.proveedor !== 'matias') return volver('Elige una factura ya aceptada por la DIAN para hacer la nota crédito');
    factura = { numero: r.numero, cufe: r.cufe, fecha: hoyBogota(Date.parse(r.enviado_at)) };
  }
  const { data: num, error } = await sb.rpc('matias_tomar_numero', { p_negocio: negocioId, p_documento: docId });
  const x = num as { error?: string; prefijo: string; consecutivo: number } | null;
  if (error || !x || x.error) { if (error) console.error('[matias] número', error); return volver(x?.error ?? 'No se pudo tomar el número de la factura'); }
  const r = await enviarMatias({ ambiente: c.ambiente, token, empresa_uuid: c.empresa_uuid }, { tipo: d.tipo, resolucion: d.tipo === 'nota_credito' ? c.nota_resolucion || c.resolucion : c.resolucion, prefijo: x.prefijo, consecutivo: x.consecutivo,
    tercero_tipo: d.tercero_tipo, tercero_documento: d.tercero_documento, tercero_nombre: d.tercero_nombre, tercero_correo: d.tercero_correo, items: d.items as Item[], factura });
  await sb.from('documentos_electronicos').update({ estado: r.estado, cufe: r.cufe, pdf_url: r.pdf, qr_url: r.qr, error: r.error, ...(r.estado === 'aceptado' ? { total: totales(d.items as Item[]).total } : {}) }).eq('id', docId);
  revalidatePath(ruta(negocioId));
}

async function enviarSiigo(negocioId: string, docId: string) {
  'use server';
  const p = await conModulo(negocioId, 'facturacion');
  if (!p) return;
  const { data: d } = await p.sb.from('documentos_electronicos').select('*').eq('id', docId).eq('negocio_id', negocioId).single();
  const { data: c } = await admin().from('siigo_config').select('*').eq('negocio_id', negocioId).maybeSingle();
  if (!d || !c || d.proveedor === 'matias' || !['borrador', 'error'].includes(d.estado)) return;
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
export default async function Facturacion({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const { sb, activo } = await guardia(id, 'facturacion');
  if (!activo) return <SinModulo negocioId={id} modulo="facturacion" />;
  const [{ data: cfg }, { data: docs }] = await Promise.all([
    admin().from('siigo_config').select('usuario, documento_factura, documento_recibo, documento_nota, documento_soporte, impuesto_iva, forma_pago, vendedor').eq('negocio_id', id).maybeSingle(),
    sb.from('documentos_electronicos').select('*').eq('negocio_id', id).order('created_at', { ascending: false }).limit(100),
  ]);
  const dueno = !!(await permisoDueno(id));
  const [s, { data: mt }] = await Promise.all([sesion(), admin().from('matias_config').select('activo, ambiente, token, token_vence, empresa_uuid, resolucion, prefijo, desde, hasta, siguiente, resolucion_vence, nota_resolucion, nota_prefijo, nota_siguiente, certificado_vence, cupo_mes').eq('negocio_id', id).maybeSingle()]);
  const matias = !!mt?.activo, hoy = hoyBogota();
  const { count: usados } = matias ? await admin().from('matias_envios').select('documento_id', { count: 'exact', head: true }).eq('negocio_id', id).gte('created_at', `${hoy.slice(0, 7)}-01T05:00:00Z`) : { count: 0 };
  // Lo que frena la facturación si nadie lo renueva a tiempo
  const porVencer = matias ? ([['La firma digital ante la DIAN', mt.certificado_vence], ['La resolución de facturación', mt.resolucion_vence], ['La conexión con MATIAS', mt.token_vence]] as [string, string | null][]).filter(([, f]) => f && diasEntre(hoy, f) <= 30).map(([t, f]) => (f! < hoy ? `${t} venció el ${f}.` : `${t} vence el ${f}.`)) : [];
  if (matias && mt.hasta - mt.siguiente < 50) porVencer.push(`Quedan ${Math.max(0, mt.hasta - mt.siguiente + 1)} números de la resolución.`);
  const facturas = (docs ?? []).filter((d) => d.tipo === 'factura' && (matias ? d.proveedor === 'matias' && d.estado === 'aceptado' : d.siigo_id));
  const tipos = Object.entries(TIPOS).filter(([k]) => !matias || k === 'factura' || k === 'nota_credito');
  const texto = (i: Item[]) => i.map((x) => [x.codigo, x.descripcion, x.cantidad, String(x.precio).replace('.', ','), x.iva ? 'sí' : 'no'].join(' | ')).join('\n');
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Facturación electrónica</h1>
      {error && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{error}</p>}
      {!!porVencer.length && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{porVencer.join(' ')} Escríbenos por Soporte para renovarlo.</p>}
      {matias ? <p className="max-w-3xl text-sm text-suave">Las facturas salen directo a la DIAN con tu resolución {mt.resolucion}. {mt.cupo_mes ? `Este mes llevas ${usados ?? 0} de ${mt.cupo_mes} documentos.` : `Este mes llevas ${usados ?? 0} documentos.`}{mt.ambiente === 'pruebas' && <b> Está en modo de pruebas: lo que envíes no tiene validez legal.</b>}</p>
        : <p className="max-w-3xl text-sm text-suave">Los documentos salen desde tu propia cuenta de Siigo, que valida ante la DIAN. Tu licencia de Siigo la pagas tú. {!cfg && 'Primero conecta tu cuenta abajo.'}</p>}
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[720px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Documento</th><th>Tercero</th><th>Total</th><th>Estado</th><th>Número / CUFE</th><th /></tr></thead>
          <tbody>{(docs ?? []).map((d) => (
            <tr key={d.id} className="border-t border-borde align-top"><td className="py-2">{TIPOS[d.tipo]}<p className="text-xs text-suave">{new Date(d.created_at).toLocaleDateString('es-CO')}</p></td><td>{d.tercero_nombre}<p className="text-xs text-suave">{d.tercero_documento}</p></td><td>{pesos(Number(d.total))}</td>
              <td><span className={`chip ${d.estado === 'error' || d.estado === 'rechazado' ? 'text-red-500' : ''}`}>{d.estado.replace('_', ' ')}</span>{d.error && <p className="max-w-56 text-xs text-red-500">{d.error}</p>}</td>
              <td className="text-xs">{d.numero}{d.cufe && <p className="max-w-40 truncate text-suave" title={d.cufe}>{d.cufe}</p>}{d.pdf_url && <a href={d.pdf_url} target="_blank" rel="noopener" className="mr-2 underline">PDF</a>}{d.qr_url && <a href={d.qr_url} target="_blank" rel="noopener" className="underline">Ver en la DIAN</a>}</td>
              <td>{matias && ['factura', 'nota_credito'].includes(d.tipo) && (['borrador', 'error', 'rechazado', 'por_confirmar', 'enviando'].includes(d.estado)) && !d.siigo_id && <form action={enviarDian.bind(null, id, d.id)}><button className="boton boton-primario py-1 text-xs">{d.estado === 'borrador' ? 'Enviar a la DIAN' : 'Reintentar'}</button></form>}
                {!matias && cfg && d.proveedor !== 'matias' && ['borrador', 'error'].includes(d.estado) && <form action={enviarSiigo.bind(null, id, d.id)}><button className="boton boton-primario py-1 text-xs">Enviar a Siigo</button></form>}
                {['borrador', 'error', 'rechazado'].includes(d.estado) && ['factura', 'nota_credito', 'documento_soporte'].includes(d.tipo) && <details className="mt-1"><summary className="cursor-pointer text-xs underline">Editar</summary><form action={editar.bind(null, id, d.id)} className="mt-1 grid w-72 gap-1">
                  <input name="tercero_nombre" defaultValue={d.tercero_nombre} required aria-label="Nombre" className="campo text-xs" />
                  <div className="flex gap-1"><select name="tercero_tipo" defaultValue={d.tercero_tipo ?? 'cedula'} aria-label="Tipo de documento" className="campo text-xs"><option value="cedula">Cédula</option><option value="nit">NIT</option></select><input name="tercero_documento" defaultValue={d.tercero_documento} required aria-label="Documento" className="campo text-xs" /></div>
                  <input name="tercero_correo" type="email" defaultValue={d.tercero_correo ?? ''} placeholder="Correo" className="campo text-xs" />
                  <textarea name="items" rows={4} defaultValue={texto(d.items as Item[])} aria-label="Ítems" className="campo font-mono text-[11px]" /><button className="boton boton-linea py-1 text-xs">Guardar</button></form></details>}</td></tr>))}</tbody></table>
        {!docs?.length && <p className="text-sm text-suave">Aún no hay documentos.</p>}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={crear.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Documento nuevo</h2>
          <label><span className="etiqueta">Tipo</span><select name="tipo" className="campo">{tipos.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span className="etiqueta">Nota crédito de la factura</span><select name="referencia_id" className="campo"><option value="">—</option>{facturas.map((f) => <option key={f.id} value={f.id}>{f.numero ?? f.siigo_id} · {f.tercero_nombre}</option>)}</select></label>
          <label><span className="etiqueta">Cliente o proveedor</span><input name="tercero_nombre" required className="campo" /></label>
          <label><span className="etiqueta">Tipo de documento</span><select name="tercero_tipo" className="campo"><option value="cedula">Cédula</option><option value="nit">NIT</option></select></label>
          <label><span className="etiqueta">Número (sin dígito de verificación)</span><input name="tercero_documento" required className="campo" /></label>
          <label><span className="etiqueta">Correo para enviarle la factura</span><input name="tercero_correo" type="email" className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">Ítems: código | descripción | cantidad | precio sin IVA | iva (sí/no). Uno por línea</span><textarea name="items" rows={4} className="campo font-mono text-xs" placeholder={'VG-08 | Alquiler vestido de gala | 1 | 250000 | sí\nARR | Arreglo de bota | 1 | 30000 | no'} /></label>
          {!matias && <label><span className="etiqueta">Valor (solo recibos y anticipos)</span><input name="valor" type="number" min={0} className="campo" /></label>}
          <div className="flex items-end"><button className="boton boton-primario">Crear borrador</button></div>
        </form>
        {!matias && dueno && <form action={guardarConfig.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Cuenta de Siigo {cfg && <span className="chip ml-2">Conectada</span>}</h2>
          <p className="text-xs text-suave sm:col-span-2">En Siigo Nube: Alianzas → Mi credencial de API. Los números de cada documento, del IVA, de la forma de pago y del vendedor los da tu Siigo (te ayudamos en la implementación).</p>
          <label><span className="etiqueta">Usuario de la API</span><input name="usuario" defaultValue={cfg?.usuario ?? ''} required className="campo" /></label>
          <label><span className="etiqueta">Llave de acceso {cfg ? '(guardada)' : ''}</span><input name="llave" type="password" autoComplete="off" className="campo" /></label>
          {([['documento_factura', 'Id tipo factura'], ['documento_recibo', 'Id recibo de caja'], ['documento_nota', 'Id nota crédito'], ['documento_soporte', 'Id documento soporte'], ['impuesto_iva', 'Id IVA 19 %'], ['forma_pago', 'Id forma de pago'], ['vendedor', 'Id vendedor']] as const).map(([k, t]) => (
            <label key={k}><span className="etiqueta">{t}</span><input name={k} type="number" defaultValue={cfg?.[k] ?? ''} className="campo" /></label>
          ))}
          <button className="boton boton-linea">Guardar</button>
        </form>}
        {s?.esAdmin && <form action={guardarMatias.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">MATIAS API <span className="chip ml-2">solo lo ve tu equipo</span></h2>
          <p className="text-xs text-suave sm:col-span-2">Al activarla, este negocio factura por MATIAS y deja de usar Siigo. Prueba primero en modo de pruebas.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={matias} />Activa</label>
          <label><span className="etiqueta">Ambiente</span><select name="ambiente" defaultValue={mt?.ambiente ?? 'pruebas'} className="campo"><option value="pruebas">Pruebas</option><option value="produccion">Producción</option></select></label>
          <label><span className="etiqueta">Token {mt?.token ? '(guardado)' : '(vacío = el general)'}</span><input name="token" type="password" autoComplete="off" className="campo" /></label>
          <label><span className="etiqueta">El token vence</span><input name="token_vence" type="date" defaultValue={mt?.token_vence ?? ''} className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">UUID de la empresa en MATIAS</span><input name="empresa_uuid" defaultValue={mt?.empresa_uuid ?? ''} className="campo" /></label>
          <label><span className="etiqueta">Resolución de facturación</span><input name="resolucion" required defaultValue={mt?.resolucion ?? ''} className="campo" /></label>
          <label><span className="etiqueta">La resolución vence</span><input name="resolucion_vence" type="date" defaultValue={mt?.resolucion_vence ?? ''} className="campo" /></label>
          {([['prefijo', 'Prefijo', mt?.prefijo, 'text'], ['desde', 'Desde el número', mt?.desde, 'number'], ['hasta', 'Hasta el número', mt?.hasta, 'number'], ['siguiente', 'Siguiente número', mt?.siguiente, 'number'], ['nota_resolucion', 'Resolución de notas crédito', mt?.nota_resolucion, 'text'], ['nota_prefijo', 'Prefijo de notas crédito', mt?.nota_prefijo ?? 'NC', 'text'], ['nota_siguiente', 'Siguiente nota crédito', mt?.nota_siguiente ?? 1, 'number'], ['cupo_mes', 'Documentos al mes (vacío = sin tope)', mt?.cupo_mes, 'number']] as const).map(([k, t, v, tipo]) => <label key={k}><span className="etiqueta">{t}</span><input name={k} type={tipo} defaultValue={v ?? ''} className="campo" /></label>)}
          <label><span className="etiqueta">La firma digital vence</span><input name="certificado_vence" type="date" defaultValue={mt?.certificado_vence ?? ''} className="campo" /></label>
          <div className="flex items-end"><button className="boton boton-linea">Guardar MATIAS</button></div>
        </form>}
      </div>
    </div>
  );
}
