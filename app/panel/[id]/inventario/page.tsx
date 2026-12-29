import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { disponibles, extender, mover, reservasVigentes, type Existencia, type Reserva } from '@/lib/inventario';
import { conMensajes, pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import FotosProducto from '@/components/FotosProducto';
import { borrarFoto, subirFoto } from './fotos';
import { fotosDe } from '@/lib/catalogos';

const TIPOS: [string, string][] = [['entrada', 'Entrada'], ['salida', 'Salida'], ['traslado', 'Traslado a otra sede'], ['ajuste', 'Ajuste por conteo'], ['a_mantenimiento', 'Enviar a mantenimiento'], ['de_mantenimiento', 'Regresa de mantenimiento']];
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const ruta = (id: string) => `/panel/${id}/inventario`;

async function guardarProducto(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'inventario');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = {
    nombre: String(f.get('nombre') || '').trim(), sku: String(f.get('sku') || '').trim() || null, categoria: String(f.get('categoria') || '') || null,
    descripcion: String(f.get('descripcion') || '') || null, modo: String(f.get('modo') || 'venta'), precio: Number(f.get('precio')) || 0,
    costo: Number(f.get('costo')) || 0, stock_minimo: Number(f.get('stock_minimo')) || 0, talla: String(f.get('talla') || '').trim() || null, color: String(f.get('color') || '').trim() || null, coleccion: String(f.get('coleccion') || '').trim() || null, publico: f.get('publico') === 'on',
  };
  if (!fila.nombre) return;
  if (id) { await p.sb.from('productos').update(fila).eq('id', id).eq('negocio_id', negocioId); }
  else {
    const { data: nuevo } = await p.sb.from('productos').insert({ ...fila, negocio_id: negocioId }).select('id').single();
    const cant = Number(f.get('cantidad')) || 0, sede = String(f.get('sede_id') || '');
    if (nuevo && cant > 0 && sede) await mover(p.sb, negocioId, { producto_id: nuevo.id, sede_id: sede, tipo: 'entrada', cantidad: cant, nota: 'Inventario inicial' });
  }
  revalidatePath(ruta(negocioId));
}

async function movimiento(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'inventario');
  if (!p) return;
  const { data: { user } } = await p.sb.auth.getUser();
  await mover(p.sb, negocioId, {
    producto_id: String(f.get('producto_id')), sede_id: String(f.get('sede_id')), sede_destino_id: String(f.get('sede_destino_id') || '') || null,
    tipo: String(f.get('tipo')), cantidad: Math.abs(Number(f.get('cantidad')) || 0), nota: String(f.get('nota') || '') || null, user_id: user?.id ?? null,
  });
  revalidatePath(ruta(negocioId));
}

async function reservar(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'inventario');
  if (!p) return;
  const r = { producto_id: String(f.get('producto_id')), sede_id: String(f.get('sede_id')), desde: String(f.get('desde')), hasta: String(f.get('hasta') || f.get('desde')), cantidad: Math.max(1, Number(f.get('cantidad')) || 1) };
  if (r.hasta < r.desde) return;
  const [{ data: ex }, res] = await Promise.all([
    p.sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('producto_id', r.producto_id),
    reservasVigentes(p.sb, negocioId, r.desde, [r.producto_id]),
  ]);
  if (disponibles(r.producto_id, r.sede_id, (ex ?? []) as Existencia[], res, r.desde, r.hasta) < r.cantidad) throw new Error('No hay unidades libres en esas fechas en esa sede');
  await p.sb.from('reservas_articulo').insert({ ...r, negocio_id: negocioId, cliente: String(f.get('cliente') || '') || null });
  revalidatePath(ruta(negocioId));
}

async function estadoReserva(negocioId: string, reservaId: string, estado: string) {
  'use server';
  const p = await conModulo(negocioId, 'inventario');
  if (!p || !['entregado', 'devuelto', 'cancelado'].includes(estado)) return;
  await p.sb.from('reservas_articulo').update({ estado }).eq('id', reservaId).eq('negocio_id', negocioId).is('alquiler_id', null); // las de un alquiler se mueven desde Alquiler
  revalidatePath(ruta(negocioId));
}

// Inventario por sede, agenda de cada artículo, traslados y mantenimiento
export default async function Inventario({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; fecha?: string }> }) {
  const { id } = await params;
  const { q, fecha } = await searchParams;
  const { sb, activo, negocio } = await guardia(id, 'inventario');
  const ia = conMensajes(negocio?.plan ?? 'responde');
  if (!activo) return <SinModulo negocioId={id} modulo="inventario" />;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '') ? fecha! : hoy();
  const [sedes, { data: prods }, { data: ex }, { data: res }, { data: movs }] = await Promise.all([
    sedesDe(sb, id),
    sb.from('productos').select('*').eq('negocio_id', id).eq('activo', true).order('nombre').limit(500),
    sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', id),
    sb.from('reservas_articulo').select('*, producto:productos(nombre), sede:sedes(nombre)').eq('negocio_id', id).in('estado', ['reservado', 'entregado', 'lavanderia']).order('desde').limit(1000),
    sb.from('movimientos_inventario').select('*, producto:productos(nombre), sede:sedes(nombre)').eq('negocio_id', id).order('created_at', { ascending: false }).limit(25),
  ]);
  const productos = (prods ?? []).filter((x) => !q || `${x.nombre} ${x.sku ?? ''} ${x.categoria ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const existencias = (ex ?? []) as Existencia[], reservas = extender((res ?? []) as (Reserva & { id: string; alquiler_id: string | null; cliente: string | null; producto: { nombre: string } | null; sede: { nombre: string } | null })[], hoy());
  const total = (pid: string, sid?: string) => existencias.filter((e) => e.producto_id === pid && (!sid || e.sede_id === sid)).reduce((s, e) => s + Number(e.cantidad), 0);
  const valorInventario = (prods ?? []).reduce((s, x) => s + total(x.id) * Number(x.costo || 0), 0);
  const bajos = (prods ?? []).filter((x) => x.modo === 'venta' && x.stock_minimo > 0 && total(x.id) <= x.stock_minimo);
  const opcionesSede = sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>);
  const opcionesProd = (prods ?? []).filter((x) => x.modo !== 'servicio').map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-3xl">Inventario y disponibilidad</h1><p className="text-sm text-suave">{ia && 'La IA consulta estas existencias antes de ofrecer algo. '}<Link href={`/catalogo/${id}`} target="_blank" className="underline">Ver catálogo público</Link></p></div>
        <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="Buscar" className="campo" /><input type="date" name="fecha" defaultValue={dia} className="campo" /><button className="boton boton-linea">Ver</button></form>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="etiqueta">Productos activos</p><p className="font-serif text-3xl">{prods?.length ?? 0}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Valor del inventario (al costo)</p><p className="font-serif text-3xl">{pesos(valorInventario)}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Por debajo del mínimo</p><p className={`font-serif text-3xl ${bajos.length ? 'text-red-500' : ''}`}>{bajos.length}</p>{!!bajos.length && <p className="text-xs text-suave">{bajos.slice(0, 4).map((b) => b.nombre).join(', ')}</p>}</div>
      </div>

      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="mb-3 text-xl">Disponibilidad el {dia}</h2>
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-suave"><tr><th className="py-2">Producto</th><th>Precio</th>{sedes.map((s) => <th key={s.id}>{s.nombre}<span className="block text-[10px] font-normal">libres / total</span></th>)}<th>Mantenimiento</th></tr></thead>
          <tbody>{productos.map((x) => (
            <tr key={x.id} className="border-t border-borde align-top">
              <td className="py-2"><details><summary className="cursor-pointer font-medium">{x.nombre}</summary>
                <form action={guardarProducto.bind(null, id)} className="mt-2 grid w-72 gap-1.5">
                  <input type="hidden" name="id" value={x.id} />
                  <input name="nombre" defaultValue={x.nombre} className="campo text-xs" />
                  <div className="flex gap-1"><input name="sku" defaultValue={x.sku ?? ''} placeholder="Código" className="campo text-xs" /><input name="categoria" defaultValue={x.categoria ?? ''} placeholder="Categoría" className="campo text-xs" /></div>
                  <div className="flex gap-1"><input name="precio" type="number" defaultValue={x.precio} className="campo text-xs" /><input name="costo" type="number" defaultValue={x.costo} placeholder="Costo" className="campo text-xs" /><input name="stock_minimo" type="number" defaultValue={x.stock_minimo} placeholder="Mín." className="campo text-xs" /></div>
                  <select name="modo" defaultValue={x.modo} className="campo text-xs"><option value="venta">Venta</option><option value="alquiler">Alquiler</option><option value="servicio">Servicio</option></select>
                  <div className="flex gap-1"><input name="talla" defaultValue={x.talla ?? ''} placeholder="Talla" className="campo text-xs" /><input name="color" defaultValue={x.color ?? ''} placeholder="Color" className="campo text-xs" /><input name="coleccion" defaultValue={x.coleccion ?? ''} placeholder="Colección" className="campo text-xs" /></div>
                  <textarea name="descripcion" defaultValue={x.descripcion ?? ''} placeholder="Descripción" className="campo text-xs" />
                  <label className="flex gap-1 text-xs"><input type="checkbox" name="publico" defaultChecked={x.publico} />{ia ? 'En el catálogo y la IA lo ofrece' : 'En el catálogo'}</label>
                  <button className="boton boton-linea py-1 text-xs">Guardar</button>
                </form>
                <FotosProducto fotos={fotosDe(x)} subir={subirFoto.bind(null, id, x.id)} borrar={borrarFoto.bind(null, id, x.id)} /></details>
                <p className="text-xs text-suave">{[x.sku, x.categoria, x.coleccion, x.talla && `talla ${x.talla}`, x.color, x.modo].filter(Boolean).join(' · ')}</p></td>
              <td>{pesos(Number(x.precio))}</td>
              {sedes.map((s) => {
                const libres = x.modo === 'servicio' ? null : disponibles(x.id, s.id, existencias, reservas, dia);
                return <td key={s.id} className={libres === 0 ? 'text-red-500' : ''}>{libres === null ? '—' : `${libres} / ${total(x.id, s.id)}`}</td>;
              })}
              <td>{existencias.filter((e) => e.producto_id === x.id).reduce((t, e) => t + Number(e.en_mantenimiento), 0) || '—'}</td>
            </tr>))}</tbody>
        </table>
        {!productos.length && <p className="text-sm text-suave">Aún no hay productos. Agrega el primero abajo.</p>}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <form action={movimiento.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Movimiento</h2>
          <label className="sm:col-span-2"><span className="etiqueta">Producto</span><select name="producto_id" required className="campo">{opcionesProd}</select></label>
          <label><span className="etiqueta">Tipo</span><select name="tipo" className="campo">{TIPOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span className="etiqueta">Cantidad</span><input name="cantidad" type="number" min={0} step="any" required className="campo" /></label>
          <label><span className="etiqueta">Sede</span><select name="sede_id" className="campo">{opcionesSede}</select></label>
          <label><span className="etiqueta">Sede destino (traslados)</span><select name="sede_destino_id" className="campo"><option value="">—</option>{opcionesSede}</select></label>
          <label className="sm:col-span-2"><span className="etiqueta">Nota</span><input name="nota" className="campo" placeholder="Llegó pedido del proveedor, conteo de fin de mes…" /></label>
          <button className="boton boton-primario">Registrar</button>
        </form>
        <form action={guardarProducto.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Producto nuevo</h2>
          <label className="sm:col-span-2"><span className="etiqueta">Nombre</span><input name="nombre" required className="campo" /></label>
          <label><span className="etiqueta">Código</span><input name="sku" className="campo" /></label>
          <label><span className="etiqueta">Categoría</span><input name="categoria" className="campo" /></label>
          <label><span className="etiqueta">Talla</span><input name="talla" className="campo" /></label>
          <label><span className="etiqueta">Color</span><input name="color" className="campo" /></label>
          <label><span className="etiqueta">Colección</span><input name="coleccion" className="campo" /></label>
          <label><span className="etiqueta">Se ofrece en</span><select name="modo" className="campo"><option value="venta">Venta</option><option value="alquiler">Alquiler</option><option value="servicio">Servicio (sin existencias)</option></select></label>
          <label><span className="etiqueta">Precio</span><input name="precio" type="number" min={0} className="campo" /></label>
          <label><span className="etiqueta">Costo</span><input name="costo" type="number" min={0} className="campo" /></label>
          <label><span className="etiqueta">Mínimo para avisar</span><input name="stock_minimo" type="number" min={0} className="campo" /></label>
          <label><span className="etiqueta">Cantidad inicial</span><input name="cantidad" type="number" min={0} className="campo" /></label>
          <label><span className="etiqueta">En la sede</span><select name="sede_id" className="campo">{opcionesSede}</select></label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="publico" defaultChecked />{ia ? 'Mostrar en el catálogo y que la IA lo ofrezca' : 'Mostrar en el catálogo'}</label>
          <button className="boton boton-primario">Agregar</button>
        </form>
      </div>

      <section className="tarjeta p-5">
        <h2 className="text-xl">Agenda de artículos (alquileres y apartados)</h2>
        <p className="text-sm text-suave">Cada reserva bloquea las unidades en esas fechas para que no se ofrezcan dos veces.</p>
        <form action={reservar.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-7">
          <select name="producto_id" required className="campo sm:col-span-2">{opcionesProd}</select>
          <select name="sede_id" className="campo">{opcionesSede}</select>
          <input type="date" name="desde" required className="campo" /><input type="date" name="hasta" className="campo" />
          <input name="cliente" placeholder="Cliente" className="campo" />
          <button className="boton boton-primario">Reservar</button>
        </form>
        <table className="mt-4 w-full text-sm"><tbody>{reservas.map((r) => (
          <tr key={r.id} className="border-t border-borde"><td className="py-2">{r.producto?.nombre}</td><td>{r.sede?.nombre}</td><td>{r.desde}{r.hasta !== r.desde ? ` → ${r.hasta}` : ''}</td><td>{r.cliente}</td><td><span className="chip">{r.estado}</span></td>
            <td className="flex gap-2 py-2 text-xs">{r.alquiler_id ? <Link href={`/panel/${id}/alquiler/${r.alquiler_id}`} className="underline">Ver alquiler</Link> : <>{r.estado === 'reservado' && <form action={estadoReserva.bind(null, id, r.id, 'entregado')}><button className="underline">Entregado</button></form>}
              {r.estado === 'entregado' && <form action={estadoReserva.bind(null, id, r.id, 'devuelto')}><button className="underline">Devuelto</button></form>}
              <form action={estadoReserva.bind(null, id, r.id, 'cancelado')}><button className="text-suave underline">Cancelar</button></form></>}</td></tr>))}</tbody></table>
      </section>

      <section className="tarjeta p-5">
        <h2 className="mb-2 text-xl">Últimos movimientos</h2>
        <ul className="space-y-1 text-sm">{(movs ?? []).map((m) => <li key={m.id}><span className="chip mr-2">{TIPOS.find((t) => t[0] === m.tipo)?.[1] ?? m.tipo}</span>{m.cantidad} · {m.producto?.nombre} · {m.sede?.nombre} <span className="text-suave">{m.nota ? `· ${m.nota} ` : ''}· {new Date(m.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</span></li>)}</ul>
      </section>
    </div>
  );
}
