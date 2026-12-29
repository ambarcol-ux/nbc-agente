import Link from 'next/link';
import { bloqueo, cuentas, fechasDeEvento, situacion, type Pago } from '@/lib/alquiler';
import { configAlquiler } from '@/lib/alquiler-servidor';
import { fotosDe } from '@/lib/catalogos';
import { guardia, sedesDe } from '@/lib/guardia';
import { disponibles, reservasVigentes, type Existencia } from '@/lib/inventario';
import { esFecha, hoyBogota, sumarDias } from '@/lib/lotes';
import { todas } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import * as acc from './acciones';

const PESTANAS = [['', 'Entregas y devoluciones'], ['nuevo', 'Nuevo alquiler'], ['todos', 'Todos'], ['ajustes', 'Ajustes']] as const;
const fechaCorta = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
type Fila = { id: string; numero: number; cliente_nombre: string; cliente_telefono: string | null; ocasion: string | null; fecha_evento: string; entrega: string; devolucion: string; valor: number; garantia: number; multa: number; dano: number; estado: string; arreglos: string | null; arreglos_estado: string; sede_id: string };

function Cifra({ t, v, nota, alerta }: { t: string; v: string | number; nota?: string; alerta?: boolean }) {
  return <div className="tarjeta p-5"><p className="etiqueta">{t}</p><p className={`font-serif text-3xl ${alerta ? 'text-red-500' : ''}`}>{v}</p>{nota && <p className="text-xs text-suave">{nota}</p>}</div>;
}

// Alquiler por fechas: qué se entrega, qué vuelve, qué está atrasado y qué queda libre para cada evento
export default async function Alquiler({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const q = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'alquiler');
  if (!activo) return <SinModulo negocioId={id} modulo="alquiler" />;
  const v = q.v ?? '', hoy = hoyBogota();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-3xl">Alquiler</h1><p className="text-sm text-suave">Los artículos, sus fotos y tallas se cargan en <Link href={`/panel/${id}/inventario`} className="underline">Inventario</Link> con la opción Alquiler.</p></div>
        <nav className="flex flex-wrap gap-1 text-sm">{PESTANAS.map(([k, t]) => <Link key={k} href={k ? `?v=${k}` : '?'} className={`rounded-lg px-3 py-1.5 ${v === k ? 'bg-primario text-white' : 'text-suave'}`}>{t}</Link>)}</nav>
      </div>
      {q.error && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{q.error}</p>}
      {!modulos.has('inventario') && <p className="tarjeta p-3 text-sm">Este módulo necesita <b>Inventario</b> activo. <Link href={`/panel/${id}/modulos`} className="underline">Ver módulos</Link></p>}
      {v === '' && await Agenda()}
      {v === 'nuevo' && await Nuevo()}
      {v === 'todos' && await Todos()}
      {v === 'ajustes' && await Ajustes()}
    </div>
  );

  async function Agenda() {
    const limite = sumarDias(hoy, 14);
    const [abiertos, pagos, { data: lav }, sedes] = await Promise.all([
      todas<Fila>((a, b) => sb.from('alquileres').select('*').eq('negocio_id', id).in('estado', ['reservado', 'entregado']).order('numero').range(a, b)),
      todas<{ alquiler_id: string } & Pago>((a, b) => sb.from('alquiler_pagos').select('id, alquiler_id, tipo, valor').eq('negocio_id', id).order('id').range(a, b)),
      sb.from('reservas_articulo').select('id, hasta, cantidad, producto:productos(nombre, sku), alquiler_id').eq('negocio_id', id).eq('estado', 'lavanderia').order('hasta').limit(200),
      sedesDe(sb, id),
    ]);
    const { data: devueltos } = await sb.from('alquileres').select('id, numero, cliente_nombre, valor, garantia, multa, dano, estado').eq('negocio_id', id).in('estado', ['devuelto', 'cancelado']).order('numero', { ascending: false }).limit(300);
    const de = (a: string) => pagos.filter((p) => p.alquiler_id === a);
    const porDevolver = (devueltos ?? []).map((a) => ({ ...a, k: cuentas(a, de(a.id)) })).filter((a) => a.k.porDevolver > 0);
    const garantias = abiertos.reduce((s, a) => s + cuentas(a, de(a.id)).enPoder, 0) + porDevolver.reduce((s, a) => s + a.k.porDevolver, 0);
    const tarde = abiertos.filter((a) => situacion(a, hoy).alerta), arreglos = abiertos.filter((a) => a.arreglos_estado === 'pendiente');
    // Cada día: lo que sale y lo que vuelve
    const mov = abiertos.map((a) => ({ a, sale: a.estado === 'reservado', dia: a.estado === 'reservado' ? a.entrega : a.devolucion })).filter((m) => m.dia >= hoy && m.dia <= limite);
    const dias = [...new Set(mov.map((m) => m.dia))].sort();
    const sede = (s: string) => (sedes.length > 1 ? sedes.find((x) => x.id === s)?.nombre : '');
    const linea = (a: Fila) => { const k = cuentas(a, de(a.id)); return <><Link href={`/panel/${id}/alquiler/${a.id}`} className="font-medium underline">N.º {a.numero} · {a.cliente_nombre}</Link><span className="text-suave"> {[a.ocasion, sede(a.sede_id)].filter(Boolean).join(' · ')}</span>{k.saldo > 0 && <span className="chip ml-2">debe {pesos(k.saldo)}</span>}{a.arreglos_estado === 'pendiente' && <span className="chip ml-2">arreglos pendientes</span>}</>; };
    return (<>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Cifra t="Se entregan hoy" v={mov.filter((m) => m.sale && m.dia === hoy).length} />
        <Cifra t="Vuelven hoy" v={mov.filter((m) => !m.sale && m.dia === hoy).length} />
        <Cifra t="Atrasados" v={tarde.length} alerta={!!tarde.length} />
        <Cifra t="Garantías en tu poder" v={pesos(garantias)} nota="Es plata de tus clientes, no un ingreso" />
      </div>
      {!!tarde.length && <section className="tarjeta border-red-200 p-5"><h2 className="text-xl text-red-500">Atrasados</h2>
        <ul className="mt-2 space-y-2 text-sm">{tarde.map((a) => { const wa = String(a.cliente_telefono ?? '').replace(/\D/g, ''); return <li key={a.id} className="flex flex-wrap items-center gap-2"><span className="mr-auto">{linea(a)}</span><b>{situacion(a, hoy).texto}</b>
          {wa && a.estado === 'entregado' && <a target="_blank" className="underline" href={`https://wa.me/${wa.length === 10 ? '57' + wa : wa}?text=${encodeURIComponent(`Hola ${a.cliente_nombre}, te recordamos que la devolución de tu alquiler era el ${fechaCorta(a.devolucion)}. ¿A qué hora puedes traerlo?`)}`}>Escribirle</a>}</li>; })}</ul></section>}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="tarjeta h-fit p-5"><h2 className="text-xl">Próximos 14 días</h2>
          {!dias.length && <p className="mt-2 text-sm text-suave">No hay entregas ni devoluciones. <Link href="?v=nuevo" className="underline">Crear un alquiler</Link></p>}
          {dias.map((d) => <div key={d} className="mt-4"><p className="text-sm font-semibold">{d === hoy ? 'Hoy, ' : ''}{fechaCorta(d)}</p>
            <ul className="mt-1 space-y-1.5 text-sm">{mov.filter((m) => m.dia === d).map((m) => <li key={m.a.id} className="flex gap-2 border-t border-borde pt-1.5"><span className={`w-16 shrink-0 text-xs font-semibold ${m.sale ? 'text-primario-oscuro' : 'text-exito'}`}>{m.sale ? 'Entregar' : 'Recibir'}</span><span>{linea(m.a)}</span></li>)}</ul></div>)}
        </section>
        <div className="space-y-6">
          <section className="tarjeta p-5"><h2 className="text-xl">Lavandería</h2>
            {!lav?.length && <p className="mt-1 text-sm text-suave">No hay artículos en lavandería.</p>}
            <ul className="mt-2 space-y-2 text-sm">{(lav ?? []).map((l) => { const pr = l.producto as unknown as { nombre: string; sku: string | null } | null; return <li key={l.id} className="flex items-center gap-2"><span className="mr-auto">{pr?.nombre}<span className={`block text-xs ${l.hasta < hoy ? 'text-red-500' : 'text-suave'}`}>{l.hasta < hoy ? 'debía estar listo el' : 'listo el'} {fechaCorta(l.hasta)}</span></span><form action={acc.lavado.bind(null, id, '', l.id)}><button className="boton boton-linea py-1 text-xs">Ya está listo</button></form></li>; })}</ul></section>
          {!!arreglos.length && <section className="tarjeta p-5"><h2 className="text-xl">Arreglos pendientes</h2><ul className="mt-2 space-y-2 text-sm">{arreglos.map((a) => <li key={a.id} className="flex items-center gap-2"><span className="mr-auto"><Link href={`/panel/${id}/alquiler/${a.id}`} className="underline">N.º {a.numero}</Link> {a.arreglos}<span className="block text-xs text-suave">para el {fechaCorta(a.entrega)}</span></span><form action={acc.arreglosListos.bind(null, id, '', a.id)}><button className="boton boton-linea py-1 text-xs">Listo</button></form></li>)}</ul></section>}
          {!!porDevolver.length && <section className="tarjeta p-5"><h2 className="text-xl">Garantías por devolver</h2><ul className="mt-2 space-y-1 text-sm">{porDevolver.map((a) => <li key={a.id} className="flex justify-between gap-2"><Link href={`/panel/${id}/alquiler/${a.id}`} className="underline">N.º {a.numero} · {a.cliente_nombre}</Link><b>{pesos(a.k.porDevolver)}</b></li>)}</ul></section>}
        </div>
      </div>
    </>);
  }

  async function Nuevo() {
    const [sedes, c] = await Promise.all([sedesDe(sb, id), configAlquiler(sb, id)]);
    const evento = esFecha(q.evento ?? '') ? q.evento! : '', def = evento ? fechasDeEvento(evento) : { entrega: '', devolucion: '' };
    const max = (a: string, b: string) => (a > b ? a : b);
    const entrega = esFecha(q.entrega ?? '') ? q.entrega! : def.entrega && max(def.entrega, hoy), devolucion = esFecha(q.devolucion ?? '') ? q.devolucion! : def.devolucion;
    const sede = sedes.find((s) => s.id === q.sede)?.id ?? sedes[0]?.id ?? '';
    const listo = !!evento && devolucion >= entrega && entrega >= hoy;
    const volver = `?${new URLSearchParams({ v: 'nuevo', evento, entrega, devolucion, sede, ...(q.q ? { q: q.q } : {}) })}`;
    let libres: { id: string; nombre: string; sku: string | null; talla: string | null; color: string | null; precio: number; foto_url: string | null; fotos: string[] | null; hay: number }[] = [], total = 0;
    if (listo) {
      const b = bloqueo(entrega, devolucion, c);
      const [prods, ex, res] = await Promise.all([
        todas<(typeof libres)[number] & { categoria: string | null }>((x, y) => sb.from('productos').select('id, nombre, sku, categoria, talla, color, precio, foto_url, fotos').eq('negocio_id', id).eq('activo', true).eq('modo', 'alquiler').order('nombre').order('id').range(x, y)),
        todas<Existencia>((x, y) => sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', id).eq('sede_id', sede).order('producto_id').range(x, y)),
        reservasVigentes(sb, id, b.desde),
      ]);
      total = prods.length;
      const t = (q.q ?? '').toLowerCase();
      libres = prods.filter((p) => !t || `${p.nombre} ${p.sku ?? ''} ${p.categoria ?? ''} ${p.talla ?? ''} ${p.color ?? ''}`.toLowerCase().includes(t)).map((p) => ({ ...p, hay: disponibles(p.id, sede, ex, res, b.desde, b.hasta) })).filter((p) => p.hay > 0).slice(0, 120);
    }
    return (<>
      <form className="tarjeta grid items-end gap-3 p-5 sm:grid-cols-3 lg:grid-cols-6">
        <input type="hidden" name="v" value="nuevo" />
        <label><span className="etiqueta">Fecha del evento</span><input type="date" name="evento" min={hoy} required defaultValue={evento} className="campo" /></label>
        <label><span className="etiqueta">Entrega</span><input type="date" name="entrega" min={hoy} defaultValue={entrega} className="campo" /></label>
        <label><span className="etiqueta">Devolución</span><input type="date" name="devolucion" min={hoy} defaultValue={devolucion} className="campo" /></label>
        <label><span className="etiqueta">Sede</span><select name="sede" defaultValue={sede} className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
        <label><span className="etiqueta">Buscar</span><input name="q" defaultValue={q.q} placeholder="Talla, color, código" className="campo" /></label>
        <button className="boton boton-primario">Ver qué hay libre</button>
        <p className="text-xs text-suave sm:col-span-3 lg:col-span-6">Si dejas vacías la entrega y la devolución, se usan el día antes y el día después del evento. Cada artículo se aparta {c.dias_antes} {c.dias_antes === 1 ? 'día' : 'días'} antes de la entrega y {c.dias_lavanderia} después de la devolución, para lavandería.</p>
      </form>
      {evento && !listo && <p role="alert" className="tarjeta p-3 text-sm text-red-500">Revisa las fechas: la entrega no puede haber pasado y la devolución va después.</p>}
      {listo && <form action={acc.crearAlquiler.bind(null, id, volver)} className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <input type="hidden" name="fecha_evento" value={evento} /><input type="hidden" name="entrega" value={entrega} /><input type="hidden" name="devolucion" value={devolucion} /><input type="hidden" name="sede_id" value={sede} />
        <section className="tarjeta h-fit p-5"><h2 className="text-xl">Libres para el {fechaCorta(evento)}</h2>
          {!libres.length && <p className="mt-2 text-sm text-suave">{total ? 'No queda nada libre con esa búsqueda. Prueba otra fecha, talla o sede.' : 'Aún no hay artículos en alquiler. Cárgalos en Inventario.'}</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{libres.map((p) => { const foto = fotosDe(p)[0]; return (
            <label key={p.id} className="cursor-pointer rounded-xl border border-borde p-3 has-checked:border-primario has-checked:bg-primario-suave">
              {foto ? <img src={foto} alt="" className="aspect-[3/4] w-full rounded-lg object-cover" /> : <span className="grid aspect-[3/4] place-items-center rounded-lg bg-primario-suave font-serif text-3xl text-primario-oscuro">{p.nombre[0]}</span>}
              <span className="mt-2 flex items-start gap-2 text-sm font-medium"><input type="checkbox" name="producto_id" value={p.id} className="mt-1" />{p.nombre}</span>
              <span className="block text-xs text-suave">{[p.sku, p.talla && `talla ${p.talla}`, p.color, p.hay > 1 && `${p.hay} libres`].filter(Boolean).join(' · ')}</span>
              <span className="mt-1 flex gap-1"><input name={`precio_${p.id}`} type="number" min={0} defaultValue={p.precio} aria-label={`Precio de ${p.nombre}`} className="campo py-1 text-xs" />{p.hay > 1 ? <input name={`cantidad_${p.id}`} type="number" min={1} max={p.hay} defaultValue={1} aria-label={`Cantidad de ${p.nombre}`} className="campo w-16 py-1 text-xs" /> : null}</span>
            </label>); })}</div>
        </section>
        <section className="tarjeta grid h-fit gap-3 p-5"><h2 className="text-xl">Cliente</h2>
          <label><span className="etiqueta">Nombre</span><input name="cliente_nombre" required className="campo" /></label>
          <div className="grid grid-cols-2 gap-2"><label><span className="etiqueta">Documento</span><input name="cliente_documento" className="campo" /></label><label><span className="etiqueta">Celular</span><input name="cliente_telefono" className="campo" /></label></div>
          <label><span className="etiqueta">Correo</span><input name="cliente_correo" type="email" className="campo" /></label>
          <label><span className="etiqueta">Ocasión</span><input name="ocasion" placeholder="15 años, boda, grado" className="campo" /></label>
          <label><span className="etiqueta">Medidas</span><textarea name="medidas" rows={2} placeholder="Busto 88, cintura 68, cadera 94, largo 142" className="campo" /></label>
          <label><span className="etiqueta">Arreglos</span><textarea name="arreglos" rows={2} placeholder="Subir ruedo 4 cm" className="campo" /></label>
          <div className="grid grid-cols-2 gap-2"><label><span className="etiqueta">Valor de arreglos</span><input name="valor_arreglos" type="number" min={0} className="campo" /></label><label><span className="etiqueta">Garantía</span><input name="garantia" type="number" min={0} defaultValue={c.garantia || ''} className="campo" /></label></div>
          <label><span className="etiqueta">Nota interna</span><input name="nota" className="campo" /></label>
          <button className="boton boton-primario">Apartar{modulos.has('contratos') ? ' y crear contrato' : ''}</button>
        </section>
      </form>}
    </>);
  }

  async function Todos() {
    let l = sb.from('alquileres').select('*').eq('negocio_id', id).order('numero', { ascending: false }).limit(300);
    if (['reservado', 'entregado', 'devuelto', 'cancelado'].includes(q.e ?? '')) l = l.eq('estado', q.e!);
    const { data } = await l;
    const filas = ((data ?? []) as Fila[]).filter((a) => !q.q || `${a.numero} ${a.cliente_nombre} ${a.cliente_telefono ?? ''}`.toLowerCase().includes(q.q.toLowerCase()));
    const { data: pagos } = filas.length ? await sb.from('alquiler_pagos').select('alquiler_id, tipo, valor').in('alquiler_id', filas.map((a) => a.id)).limit(1000) : { data: [] };
    return (
      <section className="tarjeta overflow-x-auto p-5">
        <form className="mb-3 flex flex-wrap gap-2"><input type="hidden" name="v" value="todos" /><input name="q" defaultValue={q.q} placeholder="Cliente, celular o número" className="campo w-60" /><select name="e" defaultValue={q.e ?? ''} className="campo w-44"><option value="">Todos los estados</option><option value="reservado">Reservados</option><option value="entregado">Entregados</option><option value="devuelto">Devueltos</option><option value="cancelado">Cancelados</option></select><button className="boton boton-linea">Buscar</button></form>
        <table className="w-full min-w-[760px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">N.º</th><th>Cliente</th><th>Evento</th><th>Entrega</th><th>Devolución</th><th>Valor</th><th>Saldo</th><th>Estado</th></tr></thead>
          <tbody>{filas.map((a) => { const s = situacion(a, hoy), k = cuentas(a, (pagos ?? []).filter((p) => p.alquiler_id === a.id) as Pago[]); return <tr key={a.id} className="border-t border-borde"><td className="py-2"><Link href={`/panel/${id}/alquiler/${a.id}`} className="font-medium underline">{a.numero}</Link></td><td>{a.cliente_nombre}</td><td>{fechaCorta(a.fecha_evento)}</td><td>{fechaCorta(a.entrega)}</td><td>{fechaCorta(a.devolucion)}</td><td>{pesos(Number(a.valor))}</td><td>{pesos(k.saldo)}</td><td><span className={`chip ${s.alerta ? 'text-red-500' : ''}`}>{s.texto}</span></td></tr>; })}</tbody></table>
        {!filas.length && <p className="text-sm text-suave">No hay alquileres para mostrar.</p>}
      </section>
    );
  }

  async function Ajustes() {
    const c = await configAlquiler(sb, id);
    const { data: pls } = modulos.has('contratos') ? await sb.from('plantillas_contrato').select('id, nombre').eq('negocio_id', id).order('nombre') : { data: [] as { id: string; nombre: string }[] };
    return (
      <form action={acc.guardarAjustes.bind(null, id)} className="tarjeta grid max-w-2xl gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-xl sm:col-span-2">Ajustes</h2>
        <label><span className="etiqueta">Días apartado antes de la entrega</span><input name="dias_antes" type="number" min={0} max={30} defaultValue={c.dias_antes} className="campo" /></label>
        <label><span className="etiqueta">Días de lavandería al volver</span><input name="dias_lavanderia" type="number" min={0} max={30} defaultValue={c.dias_lavanderia} className="campo" /></label>
        <label><span className="etiqueta">Cobro por día de retraso</span><input name="multa_dia" type="number" min={0} defaultValue={c.multa_dia} className="campo" /></label>
        <label><span className="etiqueta">Garantía sugerida</span><input name="garantia" type="number" min={0} defaultValue={c.garantia} className="campo" /></label>
        {modulos.has('contratos') && <label className="sm:col-span-2"><span className="etiqueta">Plantilla del contrato</span><select name="plantilla_id" defaultValue={c.plantilla_id ?? ''} className="campo"><option value="">Contrato base de alquiler</option>{(pls ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select><span className="text-xs text-suave">El contrato base es un punto de partida: pide a tu abogado que lo revise.</span></label>}
        <button className="boton boton-primario">Guardar</button>
      </form>
    );
  }
}
