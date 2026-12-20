import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { METODOS, efectivoTurno, masVendidos, numeroVenta, porMetodo, type VentaResumen } from '@/lib/pos';
import { anularVenta, registrarVenta, turnoAbierto, type DatosVenta } from '@/lib/venta';
import { mover } from '@/lib/inventario';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Terminal, { type ProductoPos } from '@/components/Terminal';

const ruta = (id: string) => `/panel/${id}/pos`;
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const hm = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' });

async function yo(sb: NonNullable<Awaited<ReturnType<typeof conModulo>>>['sb']) { return (await sb.auth.getUser()).data.user?.id ?? null; }

async function cobrarVenta(negocioId: string, d: DatosVenta) {
  'use server';
  const p = await conModulo(negocioId, 'pos');
  if (!p) return { ok: false as const, error: 'Sin permiso' };
  try {
    const v = await registrarVenta(p.sb, negocioId, p.modulos, d, await yo(p.sb));
    revalidatePath(ruta(negocioId));
    return { ok: true as const, ...v };
  } catch (e) { return { ok: false as const, error: (e as Error).message }; }
}

async function abrirTurno(negocioId: string, sedeId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'pos');
  if (!p || await turnoAbierto(p.sb, negocioId, sedeId)) return;
  await p.sb.from('pos_turnos').insert({ negocio_id: negocioId, sede_id: sedeId, base: Math.max(0, Number(f.get('base')) || 0), abierto_por: await yo(p.sb) });
  revalidatePath(ruta(negocioId));
}

async function cerrarTurno(negocioId: string, turnoId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'pos');
  if (!p) return;
  const { data: t } = await p.sb.from('pos_turnos').select('*').eq('id', turnoId).eq('negocio_id', negocioId).is('cerrado_at', null).single();
  if (!t) return;
  const { data: vs } = await p.sb.from('pos_ventas').select('estado, total, aplicado, items').eq('turno_id', t.id);
  const esperado = efectivoTurno(Number(t.base), (vs ?? []) as VentaResumen[]), contado = Math.max(0, Number(f.get('contado')) || 0);
  await p.sb.from('pos_turnos').update({ cerrado_at: new Date().toISOString(), cerrado_por: await yo(p.sb), esperado, contado, diferencia: contado - esperado, nota: String(f.get('nota') || '') || null }).eq('id', t.id);
  revalidatePath(ruta(negocioId));
}

async function anular(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'pos');
  if (!p) return;
  await anularVenta(p.sb, negocioId, p.modulos, String(f.get('id')), String(f.get('motivo') || ''), await yo(p.sb)).catch(() => null);
  revalidatePath(ruta(negocioId));
}

async function guardarProducto(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'pos');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || '').trim(), categoria: String(f.get('categoria') || '').trim() || null, sku: String(f.get('sku') || '').trim() || null,
    precio: Math.max(0, Number(f.get('precio')) || 0), costo: Math.max(0, Number(f.get('costo')) || 0), activo: f.get('activo') !== 'off' };
  if (!fila.nombre) return;
  let pid = id;
  if (id) await p.sb.from('productos').update(fila).eq('id', id).eq('negocio_id', negocioId);
  else { const { data } = await p.sb.from('productos').insert({ ...fila, negocio_id: negocioId, modo: 'venta' }).select('id').single(); pid = data?.id ?? ''; }
  // Unidades que entran a la sede (deja el producto con control de existencias)
  const entra = Number(f.get('entra')) || 0, sede = String(f.get('sede_id') || '');
  if (pid && sede && entra > 0) await mover(p.sb, negocioId, { producto_id: pid, sede_id: sede, tipo: 'entrada', cantidad: entra, nota: 'Entrada desde el punto de venta', origen: 'manual', user_id: await yo(p.sb) });
  revalidatePath(ruta(negocioId));
}

const PEST = [['', 'Vender'], ['ventas', 'Ventas'], ['productos', 'Productos'], ['turnos', 'Turnos de caja']] as const;

// Punto de venta por sede: vende con cuadros grandes, cobra en uno o varios medios, descuenta inventario y entra a la caja
export default async function Pos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; s?: string; dia?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'pos');
  if (!activo) return <SinModulo negocioId={id} modulo="pos" />;
  const v = q.v ?? '';
  const sedes = await sedesDe(sb, id);
  const sede = sedes.find((s) => s.id === q.s) ?? sedes[0];
  if (!sede) return <p className="tarjeta p-5">Primero crea una sede en <Link href={`/panel/${id}/sedes`} className="underline">Sedes</Link>.</p>;
  const qs = (extra: Record<string, string>) => `?${new URLSearchParams({ ...(q.s ? { s: q.s } : {}), ...extra })}`;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-3xl">Punto de venta</h1>
        {sedes.length > 1 && <nav className="flex gap-1 text-sm">{sedes.map((s) => <Link key={s.id} href={`?${new URLSearchParams({ s: s.id, ...(v ? { v } : {}) })}`} className={`rounded-lg border px-3 py-1.5 ${s.id === sede.id ? 'border-primario text-primario-oscuro' : 'border-borde text-suave'}`}>{s.nombre}</Link>)}</nav>}
        <nav className="flex flex-wrap gap-1 text-sm">{PEST.map(([k, t]) => <Link key={k} href={qs(k ? { v: k } : {})} className={`rounded-lg px-3 py-1.5 ${v === k ? 'bg-primario text-white' : 'text-suave'}`}>{t}</Link>)}</nav>
      </div>
      {v === '' && await Vender()}
      {v === 'ventas' && await Ventas()}
      {v === 'productos' && await Productos()}
      {v === 'turnos' && await Turnos()}
    </div>
  );

  async function productosPos(): Promise<ProductoPos[]> {
    const [{ data: ps }, { data: ex }] = await Promise.all([
      sb.from('productos').select('id, nombre, precio, categoria').eq('negocio_id', id).eq('activo', true).neq('modo', 'alquiler').order('nombre'),
      sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', id),
    ]);
    return (ps ?? []).filter((p) => Number(p.precio) > 0).map((p) => {
      const filas = (ex ?? []).filter((e) => e.producto_id === p.id), aqui = filas.find((e) => e.sede_id === sede.id);
      return { id: p.id, nombre: p.nombre, precio: Number(p.precio), categoria: p.categoria, stock: filas.length ? Math.max(0, Number(aqui?.cantidad ?? 0) - Number(aqui?.en_mantenimiento ?? 0)) : null };
    });
  }

  async function Vender() {
    const turno = await turnoAbierto(sb, id, sede.id);
    if (!turno) return (
      <form action={abrirTurno.bind(null, id, sede.id)} className="tarjeta max-w-md space-y-3 p-6">
        <h2 className="text-2xl">Abrir caja · {sede.nombre}</h2>
        <p className="text-sm text-suave">Cuenta el efectivo con el que empiezas (la base para dar devueltas).</p>
        <label className="block"><span className="etiqueta">Base en efectivo</span><input name="base" type="number" min={0} defaultValue={100000} className="campo text-lg" /></label>
        <button className="boton boton-primario w-full py-3">Abrir caja</button>
      </form>
    );
    const [productos, { data: vs }] = await Promise.all([productosPos(), sb.from('pos_ventas').select('estado, total, aplicado, items').eq('turno_id', turno.id)]);
    const ventas = (vs ?? []) as VentaResumen[];
    const pm = porMetodo(ventas), esperado = efectivoTurno(Number(turno.base), ventas);
    return (<>
      <Terminal negocioId={id} sedeId={sede.id} productos={productos} cobrar={cobrarVenta.bind(null, id)} />
      <details className="tarjeta p-5">
        <summary className="cursor-pointer text-lg">Caja abierta desde las {hm(turno.abierto_at)} · {ventas.filter((x) => x.estado === 'pagada').length} ventas · {pesos(Object.values(pm).reduce((a, b) => a + b, 0))}</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <ul className="space-y-1 text-sm"><li>Base: {pesos(Number(turno.base))}</li>{Object.entries(pm).map(([m, val]) => <li key={m}>{METODOS[m]}: {pesos(val)}</li>)}<li className="font-semibold">Efectivo que debe haber: {pesos(esperado)}</li></ul>
          <form action={cerrarTurno.bind(null, id, turno.id)} className="space-y-2">
            <label className="block"><span className="etiqueta">Efectivo contado</span><input name="contado" type="number" min={0} required className="campo" /></label>
            <label className="block"><span className="etiqueta">Nota</span><input name="nota" className="campo" /></label>
            <button className="boton boton-linea">Cerrar caja</button>
          </form>
        </div>
      </details>
    </>);
  }

  async function Ventas() {
    const dia = q.dia && /^\d{4}-\d{2}-\d{2}$/.test(q.dia) ? q.dia : hoy();
    const { data: vs } = await sb.from('pos_ventas').select('*').eq('negocio_id', id).eq('sede_id', sede.id)
      .gte('created_at', new Date(Date.parse(`${dia}T00:00:00-05:00`)).toISOString()).lte('created_at', new Date(Date.parse(`${dia}T23:59:59-05:00`)).toISOString()).order('created_at', { ascending: false });
    const ventas = vs ?? [];
    const pm = porMetodo(ventas as VentaResumen[]), top = masVendidos(ventas as VentaResumen[]);
    const total = Object.values(pm).reduce((a, b) => a + b, 0), pagadas = ventas.filter((x) => x.estado === 'pagada');
    return (<>
      <form className="no-print flex items-end gap-2">{q.s && <input type="hidden" name="s" value={q.s} />}<input type="hidden" name="v" value="ventas" />
        <label><span className="etiqueta">Día</span><input type="date" name="dia" defaultValue={dia} className="campo" /></label><button className="boton boton-linea">Ver</button></form>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="tarjeta p-4"><p className="text-sm text-suave">Vendido</p><p className="text-2xl font-bold">{pesos(total)}</p></div>
        <div className="tarjeta p-4"><p className="text-sm text-suave">Ventas</p><p className="text-2xl font-bold">{pagadas.length}</p></div>
        <div className="tarjeta p-4"><p className="text-sm text-suave">Ticket promedio</p><p className="text-2xl font-bold">{pesos(pagadas.length ? total / pagadas.length : 0)}</p></div>
        <div className="tarjeta p-4 text-sm"><p className="text-suave">Por medio de pago</p>{Object.entries(pm).map(([m, val]) => <p key={m}>{METODOS[m]}: {pesos(val)}</p>)}</div>
      </div>
      {top.length > 0 && <section className="tarjeta p-5"><h2 className="text-xl">Lo más vendido</h2><ul className="mt-2 space-y-1 text-sm">{top.map((t) => <li key={t.nombre}>{t.nombre} · {t.unidades} und · {pesos(t.valor)}</li>)}</ul></section>}
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[720px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Número</th><th>Hora</th><th>Productos</th><th>Pago</th><th>Total</th><th /></tr></thead>
          <tbody>{ventas.map((x) => (
            <tr key={x.id} className={`border-t border-borde align-top ${x.estado === 'anulada' ? 'opacity-50' : ''}`}>
              <td className="py-2"><Link href={`/panel/${id}/pos/recibo/${x.id}`} className="font-medium underline">{numeroVenta(x.numero)}</Link>{x.estado === 'anulada' && <p className="text-xs text-red-700">Anulada: {x.motivo_anulacion}</p>}</td>
              <td>{hm(x.created_at)}</td><td>{(x.items as { nombre: string; cantidad: number }[]).map((i) => `${i.cantidad} ${i.nombre}`).join(', ')}</td>
              <td>{(x.aplicado as { metodo: string }[]).map((a) => METODOS[a.metodo]).join(' + ')}</td><td className="font-semibold">{pesos(Number(x.total))}</td>
              <td>{x.estado === 'pagada' && <details><summary className="cursor-pointer text-xs underline">Anular</summary>
                <form action={anular.bind(null, id)} className="mt-1 flex gap-1"><input type="hidden" name="id" value={x.id} /><input name="motivo" required placeholder="Motivo" className="campo py-1 text-xs" /><button className="boton boton-linea px-2 py-1 text-xs">Anular</button></form></details>}</td>
            </tr>))}</tbody></table>
        {!ventas.length && <p className="text-sm text-suave">No hay ventas este día en {sede.nombre}.</p>}
        <p className="mt-3 text-xs text-suave">Anular devuelve los productos al inventario y saca el ingreso de la caja; el número no se vuelve a usar.{modulos.has('caja') ? '' : ' Con el módulo Caja y finanzas, cada venta entra sola a la caja del día.'}</p>
      </section>
    </>);
  }

  async function Productos() {
    const productos = await productosPos();
    const { data: todos } = await sb.from('productos').select('id, nombre, sku, categoria, precio, costo, activo').eq('negocio_id', id).neq('modo', 'alquiler').order('activo', { ascending: false }).order('nombre');
    const Form = ({ p }: { p?: NonNullable<typeof todos>[number] }) => (
      <form action={guardarProducto.bind(null, id)} className="mt-2 grid gap-2 sm:grid-cols-4"><input type="hidden" name="id" value={p?.id ?? ''} /><input type="hidden" name="sede_id" value={sede.id} />
        <label className="sm:col-span-2"><span className="etiqueta">Nombre</span><input name="nombre" defaultValue={p?.nombre} required className="campo" /></label>
        <label><span className="etiqueta">Categoría</span><input name="categoria" defaultValue={p?.categoria ?? ''} className="campo" placeholder="Bebidas" /></label>
        <label><span className="etiqueta">Código</span><input name="sku" defaultValue={p?.sku ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Precio de venta (con IVA)</span><input name="precio" type="number" min={0} defaultValue={p?.precio ?? ''} required className="campo" /></label>
        <label><span className="etiqueta">Costo</span><input name="costo" type="number" min={0} defaultValue={p?.costo ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Unidades que entran a {sede.nombre}</span><input name="entra" type="number" min={0} className="campo" placeholder="Vacío = sin control de unidades" /></label>
        <label><span className="etiqueta">Estado</span><select name="activo" defaultValue={p?.activo === false ? 'off' : 'on'} className="campo"><option value="on">A la venta</option><option value="off">Oculto</option></select></label>
        <button className="boton boton-primario sm:w-fit">Guardar</button>
      </form>);
    return (<>
      <p className="max-w-3xl text-sm text-suave">Son los mismos productos del inventario{modulos.has('inventario') ? <> (traslados, ajustes y mantenimiento en <Link href={`/panel/${id}/inventario`} className="underline">Inventario</Link>)</> : ''}. Si un producto tiene unidades registradas, el punto de venta no deja vender más de las que hay en la sede; si no (un plato o un servicio), se vende sin límite.</p>
      <details className="tarjeta p-5" open={!todos?.length}><summary className="cursor-pointer text-xl">Producto nuevo</summary><Form /></details>
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[640px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Producto</th><th>Categoría</th><th>Precio</th><th>Costo</th><th>En {sede.nombre}</th></tr></thead>
          <tbody>{(todos ?? []).map((p) => { const pp = productos.find((x) => x.id === p.id); return (
            <tr key={p.id} className={`border-t border-borde align-top ${p.activo ? '' : 'opacity-50'}`}><td className="py-2"><details><summary className="cursor-pointer font-medium">{p.nombre}</summary><Form p={p} /></details><p className="text-xs text-suave">{p.sku}</p></td>
              <td>{p.categoria}</td><td>{pesos(Number(p.precio))}</td><td>{pesos(Number(p.costo))}</td><td>{pp?.stock ?? 'Sin control'}</td></tr>); })}</tbody></table>
      </section>
    </>);
  }

  async function Turnos() {
    const { data: ts } = await sb.from('pos_turnos').select('*').eq('negocio_id', id).eq('sede_id', sede.id).order('abierto_at', { ascending: false }).limit(40);
    return (
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[640px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Abierta</th><th>Cerrada</th><th>Base</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Nota</th></tr></thead>
          <tbody>{(ts ?? []).map((t) => (
            <tr key={t.id} className="border-t border-borde"><td className="py-2">{new Date(t.abierto_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</td><td>{t.cerrado_at ? new Date(t.cerrado_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) : <span className="chip">Abierta</span>}</td>
              <td>{pesos(Number(t.base))}</td><td>{t.esperado != null ? pesos(Number(t.esperado)) : ''}</td><td>{t.contado != null ? pesos(Number(t.contado)) : ''}</td>
              <td className={Number(t.diferencia) < 0 ? 'text-red-700' : ''}>{t.diferencia != null ? pesos(Number(t.diferencia)) : ''}</td><td>{t.nota}</td></tr>))}</tbody></table>
      </section>
    );
  }
}
