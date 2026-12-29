import Link from 'next/link';
import { bloqueo, cuentas, diasDelMes, estadoDia, fechasDeEvento, situacion, type EnCalendario, type EstadoDia, type Pago } from '@/lib/alquiler';
import { configAlquiler } from '@/lib/alquiler-servidor';
import { fotosDe } from '@/lib/catalogos';
import { guardia, sedesDe } from '@/lib/guardia';
import { disponibles, reservasVigentes, type Existencia } from '@/lib/inventario';
import { esFecha, hoyBogota, sumarDias, sumarMeses } from '@/lib/lotes';
import { todas } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import * as acc from './acciones';

const PESTANAS = [['', 'Entregas y devoluciones'], ['calendario', 'Calendario'], ['nuevo', 'Nuevo alquiler'], ['todos', 'Todos'], ['ajustes', 'Ajustes']] as const;
const fechaCorta = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const DIA: Record<EstadoDia, { t: string; c: string }> = {
  atrasado: { t: 'Atrasado', c: 'bg-red-500 text-white' }, entregado: { t: 'Alquilado', c: 'bg-primario text-white' },
  reservado: { t: 'Reservado', c: 'bg-primario/35 text-texto' }, preparacion: { t: 'Preparación o lavandería', c: 'bg-tibio/40 text-texto' },
};
type Reservada = EnCalendario & { id: string; producto_id: string; sede_id: string; cliente: string | null; cantidad: number; alquiler_id: string | null; alquiler: (EnCalendario['alquiler'] & { numero: number }) | null };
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
      {v === 'calendario' && await Calendario()}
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

  // Un renglón por artículo y una columna por día: qué está alquilado, a quién y qué queda libre
  async function Calendario() {
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.mes ?? '') ? q.mes! : hoy.slice(0, 7), dias = diasDelMes(mes), ini = dias[0], fin = dias[dias.length - 1];
    const dia = q.dia && dias.includes(q.dia) ? q.dia : dias.includes(hoy) ? hoy : ini;
    const sedes = await sedesDe(sb, id), sede = sedes.find((s) => s.id === q.sede)?.id ?? '';
    const CAMPOS = 'id, producto_id, sede_id, cliente, desde, hasta, cantidad, estado, alquiler_id, alquiler:alquileres(numero, entrega, devolucion, devuelto_el)';
    const [prods, ex, delMes, tarde] = await Promise.all([
      todas<{ id: string; nombre: string; sku: string | null; categoria: string | null; talla: string | null; color: string | null }>((a, b) => sb.from('productos').select('id, nombre, sku, categoria, talla, color').eq('negocio_id', id).eq('activo', true).eq('modo', 'alquiler').order('nombre').order('id').range(a, b)),
      todas<Existencia>((a, b) => sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', id).order('producto_id').order('sede_id').range(a, b)),
      todas<Reservada>((a, b) => sb.from('reservas_articulo').select(CAMPOS).eq('negocio_id', id).in('estado', ['reservado', 'entregado', 'lavanderia', 'devuelto']).lte('desde', fin).gte('hasta', ini).order('desde').order('id').range(a, b)),
      // Lo que debía volver antes de este mes y sigue por fuera
      todas<Reservada>((a, b) => sb.from('reservas_articulo').select(CAMPOS).eq('negocio_id', id).in('estado', ['entregado', 'lavanderia']).lt('hasta', ini).order('desde').order('id').range(a, b)),
    ]);
    const res = [...delMes, ...tarde].filter((r) => !sede || r.sede_id === sede), t = (q.q ?? '').toLowerCase();
    const filas = prods.filter((p) => !t || `${p.nombre} ${p.sku ?? ''} ${p.categoria ?? ''} ${p.talla ?? ''} ${p.color ?? ''}`.toLowerCase().includes(t)).map((p) => {
      const suyas = res.filter((r) => r.producto_id === p.id), hay = ex.filter((e) => e.producto_id === p.id && (!sede || e.sede_id === sede));
      const celdas = dias.map((d) => {
        const de = suyas.map((r) => ({ r, e: estadoDia(r, d, hoy) })).filter((x): x is { r: Reservada; e: EstadoDia } => !!x.e);
        const e = (Object.keys(DIA) as EstadoDia[]).find((k) => de.some((x) => x.e === k));
        return { d, de, e, ocupadas: de.reduce((s, x) => s + Number(x.r.cantidad), 0) };
      });
      return { p, celdas, total: hay.reduce((s, e) => s + Number(e.cantidad) - Number(e.en_mantenimiento), 0), sede: sede || (hay.find((e) => Number(e.cantidad) > 0)?.sede_id ?? ''), usado: celdas.some((c) => c.e) };
    }).filter((f) => f.usado || f.total > 0).sort((a, b) => Number(b.usado) - Number(a.usado));
    const vista = filas.slice(0, 100), ese = filas.flatMap((f) => f.celdas.find((c) => c.d === dia)!.de.map((x) => ({ ...x, p: f.p })));
    const ir = (m: Record<string, string>) => `?${new URLSearchParams({ v: 'calendario', mes, ...(sede ? { sede } : {}), ...(q.q ? { q: q.q } : {}), ...m })}`;
    const semana = (d: string) => 'DLMMJVS'[new Date(d).getUTCDay()];
    return (<>
      <section className="tarjeta p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={ir({ mes: sumarMeses(ini, -1).slice(0, 7) })} aria-label="Mes anterior" className="boton boton-linea px-3">←</Link>
          <h2 className="min-w-40 text-center text-xl first-letter:uppercase">{new Date(`${ini}T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
          <Link href={ir({ mes: sumarMeses(ini, 1).slice(0, 7) })} aria-label="Mes siguiente" className="boton boton-linea px-3">→</Link>
          <form className="flex flex-wrap gap-2 sm:ml-auto"><input type="hidden" name="v" value="calendario" /><input type="hidden" name="mes" value={mes} />
            {sedes.length > 1 && <select name="sede" defaultValue={sede} aria-label="Sede" className="campo w-52"><option value="">Todas las sedes</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>}
            <input name="q" defaultValue={q.q} placeholder="Nombre, talla, color" aria-label="Buscar artículo" className="campo w-48" /><button className="boton boton-linea">Buscar</button></form>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-suave">{Object.values(DIA).reverse().map((x) => <li key={x.t} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded ${x.c}`} />{x.t}</li>)}<li>Toca un día libre para alquilar el artículo.</li></ul>
        {!vista.length ? <p className="mt-4 text-sm text-suave">{q.q || sede ? 'No hay artículos con esa búsqueda.' : 'Aún no hay artículos en alquiler. Cárgalos en Inventario.'}</p> :
          <div className="mt-3 overflow-x-auto"><table className="w-full border-separate border-spacing-x-0 border-spacing-y-1 text-xs [&_td]:p-0 [&_th]:p-0">
            <thead><tr><th className="sticky left-0 z-10 min-w-36 bg-tarjeta text-left">Artículo</th>{dias.map((d) => <th key={d} className="min-w-7 text-center"><Link href={ir({ dia: d })} prefetch={false} aria-label={`Ver el ${fechaCorta(d)}`} className={`block rounded-lg py-1 ${d === dia ? 'bg-menu text-white' : d === hoy ? 'text-primario-oscuro underline' : 'text-suave'}`}><span className="block">{semana(d)}</span>{Number(d.slice(8))}</Link></th>)}</tr></thead>
            <tbody>{vista.map((f) => <tr key={f.p.id}><th scope="row" className="sticky left-0 z-10 max-w-44 bg-tarjeta pr-2! text-left"><span className="block truncate text-sm font-medium">{f.p.nombre}</span><span className="block truncate font-normal text-suave">{[f.p.sku, f.p.talla && `talla ${f.p.talla}`].filter(Boolean).join(' · ')}</span></th>
              {f.celdas.map((c) => {
                const libre = f.total - c.ocupadas > 0, uno = c.de[0]?.r, texto = c.e ? `${f.p.nombre}, ${fechaCorta(c.d)}: ${c.de.map((x) => `${DIA[x.e].t.toLowerCase()}${x.r.cliente ? `, ${x.r.cliente}` : ''}`).join('; ')}` : `${f.p.nombre}, libre el ${fechaCorta(c.d)}`;
                const clase = `grid h-9 w-full place-items-center border-r border-tarjeta ${c.e ? DIA[c.e].c : 'bg-fondo'}`;
                const cuerpo = c.e && f.total > 1 ? `${c.ocupadas}/${f.total}` : '';
                const href = c.e ? (c.de.length === 1 && uno?.alquiler_id && !libre ? `/panel/${id}/alquiler/${uno.alquiler_id}` : ir({ dia: c.d })) : libre && c.d >= hoy ? `?${new URLSearchParams({ v: 'nuevo', evento: c.d, sede: f.sede, q: f.p.sku ?? f.p.nombre })}` : '';
                return <td key={c.d}>{href ? <Link href={href} prefetch={false} title={texto} aria-label={texto} className={`${clase} hover:opacity-75`}>{cuerpo}</Link> : <span title={c.e || libre ? texto : `${f.p.nombre}: sin unidades`} className={clase}>{cuerpo}</span>}</td>;
              })}</tr>)}</tbody></table></div>}
        {filas.length > vista.length && <p className="mt-2 text-xs text-suave">Se muestran 100 de {filas.length} artículos. Usa la búsqueda para ver los demás.</p>}
      </section>
      <section className="tarjeta p-5"><h2 className="text-xl">Ocupados el {fechaCorta(dia)}</h2>
        {!ese.length && <p className="mt-1 text-sm text-suave">Todo está libre ese día.</p>}
        <ul className="mt-2 text-sm">{ese.map((x) => <li key={x.r.id} className="flex flex-wrap items-center gap-2 border-t border-borde py-2"><span className={`rounded-full px-2.5 py-0.5 text-xs ${DIA[x.e].c}`}>{DIA[x.e].t}</span><b>{Number(x.r.cantidad) > 1 ? `${x.r.cantidad} × ` : ''}{x.p.nombre}</b><span className="mr-auto text-suave">{[x.r.cliente, x.r.alquiler ? `del ${fechaCorta(x.r.alquiler.entrega)} al ${fechaCorta(x.r.alquiler.devolucion)}` : `del ${fechaCorta(x.r.desde)} al ${fechaCorta(x.r.hasta)}`].filter(Boolean).join(' · ')}</span>{x.r.alquiler_id && <Link href={`/panel/${id}/alquiler/${x.r.alquiler_id}`} className="underline">Ver alquiler{x.r.alquiler ? ` ${x.r.alquiler.numero}` : ''}</Link>}</li>)}</ul></section>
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
