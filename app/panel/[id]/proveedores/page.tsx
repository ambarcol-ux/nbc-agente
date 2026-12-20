import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo, siguienteNumero } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { mover } from '@/lib/inventario';
import { registrarEnCaja } from '@/lib/caja';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/proveedores`;
type ItemCompra = { producto_id: string | null; nombre: string; cantidad: number; costo: number };

async function guardarProveedor(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'proveedores');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || '').trim(), nit: String(f.get('nit') || '') || null, contacto: String(f.get('contacto') || '') || null, telefono: String(f.get('telefono') || '') || null, correo: String(f.get('correo') || '') || null };
  if (!fila.nombre) return;
  if (id) await p.sb.from('proveedores').update(fila).eq('id', id).eq('negocio_id', negocioId); else await p.sb.from('proveedores').insert({ ...fila, negocio_id: negocioId });
  revalidatePath(ruta(negocioId));
}

async function crearCompra(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'proveedores');
  if (!p) return;
  const productos = f.getAll('producto_id').map(String), cantidades = f.getAll('cantidad').map(Number), costos = f.getAll('costo').map(Number), nombres = f.getAll('nombre_item').map(String);
  const { data: prods } = await p.sb.from('productos').select('id, nombre').eq('negocio_id', negocioId);
  const items: ItemCompra[] = productos.map((pid, i) => ({ producto_id: pid || null, nombre: pid ? prods?.find((x) => x.id === pid)?.nombre ?? '' : nombres[i], cantidad: cantidades[i] || 0, costo: costos[i] || 0 })).filter((x) => x.nombre && x.cantidad > 0);
  if (!items.length) return;
  const total = items.reduce((s, x) => s + x.cantidad * x.costo, 0);
  await p.sb.from('compras').insert({ negocio_id: negocioId, numero: await siguienteNumero(p.sb, 'compras', negocioId), proveedor_id: String(f.get('proveedor_id')), sede_id: String(f.get('sede_id') || '') || null, items, total, vence: String(f.get('vence') || '') || null, nota: String(f.get('nota') || '') || null });
  revalidatePath(ruta(negocioId));
}

async function recibir(negocioId: string, compraId: string) {
  'use server';
  const p = await conModulo(negocioId, 'proveedores');
  if (!p) return;
  const { data: c } = await p.sb.from('compras').select('*').eq('id', compraId).eq('negocio_id', negocioId).single();
  if (!c || c.estado !== 'pedida') return;
  // Con el módulo de inventario, lo recibido entra a las existencias de la sede
  if (p.modulos.has('inventario') && c.sede_id) for (const it of c.items as ItemCompra[]) if (it.producto_id) await mover(p.sb, negocioId, { producto_id: it.producto_id, sede_id: c.sede_id, tipo: 'entrada', cantidad: it.cantidad, nota: `Compra ${c.numero}`, origen: 'compra' });
  await p.sb.from('compras').update({ estado: 'recibida', recibida_at: new Date().toISOString() }).eq('id', compraId);
  revalidatePath(ruta(negocioId));
}

async function pagar(negocioId: string, compraId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'proveedores');
  if (!p) return;
  const { data: c } = await p.sb.from('compras').select('numero, total, pagado, sede_id, estado, proveedor:proveedores(nombre)').eq('id', compraId).eq('negocio_id', negocioId).single();
  const valor = Math.min(Number(f.get('valor')) || 0, Number(c?.total ?? 0) - Number(c?.pagado ?? 0));
  if (!c || c.estado === 'anulada' || valor <= 0) return;
  const metodo = String(f.get('metodo') || 'transferencia');
  await p.sb.from('pagos_proveedor').insert({ negocio_id: negocioId, compra_id: compraId, valor, metodo });
  await p.sb.from('compras').update({ pagado: Number(c.pagado) + valor }).eq('id', compraId);
  await registrarEnCaja(p.sb, negocioId, p.modulos.has('caja'), { tipo: 'gasto', categoria: 'Compras', valor, metodo: ['efectivo', 'transferencia', 'tarjeta'].includes(metodo) ? metodo : 'otro', sede_id: c.sede_id, descripcion: `Pago compra ${c.numero} · ${(c.proveedor as unknown as { nombre: string } | null)?.nombre ?? ''}`, origen: 'compra', origen_id: compraId });
  revalidatePath(ruta(negocioId));
}

// Gestión de proveedores, portal del proveedor, pagos y compras de inventario
export default async function Proveedores({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, activo, modulos } = await guardia(id, 'proveedores');
  if (!activo) return <SinModulo negocioId={id} modulo="proveedores" />;
  const [sedes, { data: provs }, { data: compras }, { data: prods }] = await Promise.all([
    sedesDe(sb, id), sb.from('proveedores').select('*').eq('negocio_id', id).order('nombre'),
    sb.from('compras').select('*, proveedor:proveedores(nombre)').eq('negocio_id', id).order('numero', { ascending: false }).limit(100),
    modulos.has('inventario') ? sb.from('productos').select('id, nombre, costo').eq('negocio_id', id).eq('activo', true).neq('modo', 'servicio').order('nombre') : Promise.resolve({ data: [] as { id: string; nombre: string; costo: number }[] }),
  ]);
  const porPagar = (compras ?? []).filter((c) => c.estado !== 'anulada').reduce((s, c) => s + Number(c.total) - Number(c.pagado), 0);
  const sitio = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Proveedores y compras</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="etiqueta">Proveedores</p><p className="font-serif text-3xl">{provs?.length ?? 0}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Compras por recibir</p><p className="font-serif text-3xl">{(compras ?? []).filter((c) => c.estado === 'pedida').length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Por pagar a proveedores</p><p className="font-serif text-3xl">{pesos(porPagar)}</p></div>
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="mb-2 text-xl">Compras</h2>
        <table className="w-full min-w-[760px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">N.º</th><th>Proveedor</th><th>Ítems</th><th>Total</th><th>Pagado</th><th>Estado</th><th /></tr></thead>
          <tbody>{(compras ?? []).map((c) => (
            <tr key={c.id} className="border-t border-borde align-top"><td className="py-2">{c.numero}<p className="text-xs text-suave">{c.fecha}</p></td><td>{c.proveedor?.nombre}</td>
              <td className="text-xs">{(c.items as ItemCompra[]).map((i) => `${i.cantidad} × ${i.nombre}`).join(', ')}</td><td>{pesos(Number(c.total))}</td><td>{pesos(Number(c.pagado))}{c.vence && Number(c.pagado) < Number(c.total) && <p className="text-xs text-suave">vence {c.vence}</p>}</td>
              <td><span className="chip">{c.estado}</span></td>
              <td className="space-y-1">{c.estado === 'pedida' && <form action={recibir.bind(null, id, c.id)}><button className="boton boton-linea py-1 text-xs">Recibida{modulos.has('inventario') ? ' (entra al inventario)' : ''}</button></form>}
                {Number(c.pagado) < Number(c.total) && c.estado !== 'anulada' && <form action={pagar.bind(null, id, c.id)} className="flex gap-1"><input name="valor" type="number" min={1} defaultValue={Number(c.total) - Number(c.pagado)} className="campo w-28 py-1 text-xs" /><select name="metodo" className="campo w-28 py-1 text-xs"><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option></select><button className="text-xs underline">Pagar</button></form>}</td></tr>))}</tbody></table>
      </section>
      <form action={crearCompra.bind(null, id)} className="tarjeta space-y-3 p-5">
        <h2 className="text-xl">Compra nueva</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <label><span className="etiqueta">Proveedor</span><select name="proveedor_id" required className="campo">{(provs ?? []).filter((x) => x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
          <label><span className="etiqueta">Llega a la sede</span><select name="sede_id" className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
          <label><span className="etiqueta">Pagar antes de</span><input type="date" name="vence" className="campo" /></label>
          <label><span className="etiqueta">Nota</span><input name="nota" className="campo" /></label>
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-4">
            <select name="producto_id" className="campo"><option value="">{prods?.length ? 'Otro (escribe el nombre)' : 'Ítem'}</option>{(prods ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
            <input name="nombre_item" placeholder="Nombre si no está en el inventario" className="campo" /><input name="cantidad" type="number" min={0} step="any" placeholder="Cantidad" className="campo" /><input name="costo" type="number" min={0} placeholder="Costo unitario" className="campo" />
          </div>
        ))}
        <button className="boton boton-primario">Crear compra</button>
      </form>
      <section className="tarjeta p-5">
        <h2 className="text-xl">Proveedores</h2>
        <p className="text-sm text-suave">Cada proveedor tiene su portal: ve sus pedidos, lo que se le debe y lo que se le ha pagado, sin pedirte nada por WhatsApp.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">{[...(provs ?? []), null].map((x) => (
          <form key={x?.id ?? 'nuevo'} action={guardarProveedor.bind(null, id)} className="grid gap-2 rounded-xl border border-borde p-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={x?.id ?? ''} />
            <input name="nombre" defaultValue={x?.nombre} placeholder={x ? '' : 'Proveedor nuevo'} required className="campo sm:col-span-2" />
            <input name="nit" defaultValue={x?.nit ?? ''} placeholder="NIT" className="campo" /><input name="contacto" defaultValue={x?.contacto ?? ''} placeholder="Contacto" className="campo" />
            <input name="telefono" defaultValue={x?.telefono ?? ''} placeholder="Celular" className="campo" /><input name="correo" defaultValue={x?.correo ?? ''} placeholder="Correo" className="campo" />
            <div className="flex items-center gap-3 sm:col-span-2"><button className="boton boton-linea text-xs">{x ? 'Guardar' : 'Agregar'}</button>{x && <Link href={`/proveedor/${x.token_portal}`} target="_blank" className="text-xs underline">Portal del proveedor</Link>}{x && <span className="truncate text-[11px] text-suave">{sitio}/proveedor/{x.token_portal.slice(0, 6)}…</span>}</div>
          </form>))}</div>
      </section>
    </div>
  );
}
