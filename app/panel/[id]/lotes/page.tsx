import Link from 'next/link';
import { guardia, sedesDe } from '@/lib/guardia';
import { hoyBogota, sumarMeses, textoLiberacion, ultimoCorte, type Liberacion } from '@/lib/lotes';
import { cargarLotes, cargarVentas, configLotes, type Proyecto } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import PlanoPanel from '@/components/PlanoPanel';
import EditorPlano from '@/components/EditorPlano';
import * as acc from './acciones';

const PESTANAS = [['', 'Plano'], ['ventas', 'Ventas y cartera'], ['comisiones', 'Comisiones'], ['liquidaciones', 'Liquidaciones'], ['ajustes', 'Proyectos y ajustes']] as const;
const ESTADO: Record<string, string> = { separada: 'separado', activa: 'pagando', pagada: 'pagado', anulada: 'anulada' };

function Cifra({ t, v, nota, alerta }: { t: string; v: string | number; nota?: string; alerta?: boolean }) {
  return <div className="tarjeta p-5"><p className="etiqueta">{t}</p><p className={`font-serif text-3xl ${alerta ? 'text-red-500' : ''}`}>{v}</p>{nota && <p className="text-xs text-suave">{nota}</p>}</div>;
}

// Venta de lotes con vendedores a comisión: plano, ventas por cuotas, comisiones y liquidaciones
export default async function Lotes({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; p?: string; l?: string; e?: string; error?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'lotes');
  if (!activo) return <SinModulo negocioId={id} modulo="lotes" />;
  const v = q.v ?? '';
  const { data: ps } = await sb.from('proyectos_lotes').select('*').eq('negocio_id', id).order('nombre');
  const proyectos = (ps ?? []) as Proyecto[];
  const { data: als } = modulos.has('aliados') ? await sb.from('aliados').select('id, nombre, comision_pct, activo, token_portal').eq('negocio_id', id).order('nombre') : { data: [] as { id: string; nombre: string; comision_pct: number; activo: boolean; token_portal: string }[] };
  const vendedor = (a: string) => (als ?? []).find((x) => x.id === a)?.nombre ?? 'Vendedor';
  const faltan = [!modulos.has('inventario') && 'Inventario', !modulos.has('contratos') && 'Contratos y firma', !modulos.has('aliados') && 'Aliados y referidos'].filter(Boolean);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-3xl">Lotes y comisiones</h1><p className="text-sm text-suave"><Link href={`/lotes/${id}`} target="_blank" className="underline">Ver la página pública de ventas</Link> · <Link href={`/panel/${id}/asistente`} className="underline">Preguntarle al asistente</Link></p></div>
        <nav className="flex flex-wrap gap-1 text-sm">{PESTANAS.map(([k, t]) => <Link key={k} href={k ? `?v=${k}` : '?'} className={`rounded-lg px-3 py-1.5 ${v === k || (v === 'vender' && !k) ? 'bg-primario text-white' : 'text-suave'}`}>{t}</Link>)}</nav>
      </div>
      {q.error && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{q.error}</p>}
      {!!faltan.length && <p className="tarjeta p-3 text-sm">Este módulo se apoya en otros que ya existen. Te falta activar: <b>{faltan.join(', ')}</b>. <Link href={`/panel/${id}/modulos`} className="underline">Ver módulos</Link></p>}
      {v === '' && await Plano()}
      {v === 'vender' && await Vender()}
      {v === 'ventas' && await Ventas()}
      {v === 'comisiones' && await Comisiones()}
      {v === 'liquidaciones' && await Liquidaciones()}
      {v === 'ajustes' && await Ajustes()}
    </div>
  );

  async function Plano() {
    if (!proyectos.length) return <div className="tarjeta p-6"><p>Empieza creando tu primer proyecto y cargando sus lotes.</p><Link href="?v=ajustes" className="boton boton-primario mt-3">Crear proyecto</Link></div>;
    const todos = await cargarLotes(sb, id);
    const pr = proyectos.find((x) => x.id === q.p) ?? proyectos.find((x) => x.id === todos.find((l) => l.id === q.l)?.proyecto_id) ?? proyectos[0];
    const lotes = todos.filter((l) => l.proyecto_id === pr.id), l = lotes.find((x) => x.id === q.l);
    const de = (e: string) => lotes.filter((x) => x.estado === e);
    const { data: venta } = l && l.estado !== 'disponible' ? await sb.from('ventas_lote').select('id, cliente_nombre').eq('lote_id', l.id).neq('estado', 'anulada').maybeSingle() : { data: null };
    return (<>
      {proyectos.length > 1 && <nav className="flex flex-wrap gap-2 text-sm">{proyectos.map((x) => <Link key={x.id} href={`?p=${x.id}`} className={`chip ${x.id === pr.id ? 'bg-primario text-white' : ''}`}>{x.nombre}</Link>)}</nav>}
      <div className="grid gap-4 sm:grid-cols-4">
        <Cifra t="Disponibles" v={de('disponible').length} nota={`${pesos(de('disponible').reduce((s, x) => s + x.precio, 0))} por vender`} />
        <Cifra t="Separados" v={de('separado').length} /><Cifra t="Vendidos" v={de('vendido').length} />
        <Cifra t="Avance de ventas" v={`${lotes.length ? Math.round((de('vendido').length / lotes.length) * 100) : 0} %`} nota={`${lotes.length} lotes en total`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="tarjeta min-w-0 p-5"><h2 className="mb-2 text-xl">{pr.nombre}</h2><PlanoPanel lotes={lotes.map(({ id: lid, manzana, etiqueta, estado, poligono }) => ({ id: lid, manzana, etiqueta, estado, poligono }))} plano={pr.plano} elegido={l?.id ?? null} base={`/panel/${id}/lotes?p=${pr.id}`} /></section>
        <aside className="tarjeta h-fit p-5">
          {!l ? <p className="text-sm text-suave">Toca un lote para ver su ficha, separarlo o cambiar su precio.</p> : <div className="space-y-3">
            <div className="flex items-center gap-2"><h2 className="mr-auto text-2xl">Lote {l.etiqueta}</h2><span className="chip">{l.estado}</span></div>
            <p className="font-serif text-2xl">{pesos(l.precio)}</p><p className="text-sm text-suave">{l.area} m²{l.descripcion && l.descripcion !== `${l.area} m²` ? ` · ${l.descripcion}` : ''}</p>
            {l.estado === 'disponible' && <Link href={`?v=vender&l=${l.id}`} className="boton boton-primario w-full">Separar o vender</Link>}
            {venta && <Link href={`/panel/${id}/lotes/venta/${venta.id}`} className="boton boton-linea w-full">Ver venta de {venta.cliente_nombre}</Link>}
            <Link href={`/lotes/${id}?l=${l.id}`} target="_blank" className="block text-sm underline">Ficha pública para compartir</Link>
            <details key={l.id}><summary className="cursor-pointer text-sm font-medium">Editar lote</summary>
              <form action={acc.editarLote.bind(null, id, l.id, `?p=${pr.id}&l=${l.id}`)} className="mt-2 grid gap-2">
                <label><span className="etiqueta">Precio</span><input name="precio" type="number" min={1} required defaultValue={l.precio} className="campo" /></label>
                <label><span className="etiqueta">Área (m²)</span><input name="area" type="number" min={0} step="any" defaultValue={l.area} className="campo" /></label>
                <label><span className="etiqueta">Descripción</span><input name="descripcion" defaultValue={l.descripcion ?? ''} className="campo" /></label>
                <label><span className="etiqueta">Enlace de la foto</span><input name="foto_url" defaultValue={l.foto ?? ''} className="campo" /></label>
                <label><span className="etiqueta">Linderos (van en la promesa)</span><textarea name="linderos" rows={2} defaultValue={l.linderos ?? ''} className="campo" /></label>
                <label><span className="etiqueta">Matrícula inmobiliaria</span><input name="matricula" defaultValue={l.matricula ?? ''} className="campo" /></label>
                <label className="flex gap-2 text-sm"><input type="checkbox" name="bloqueado" defaultChecked={l.bloqueado} />No ofrecer este lote</label>
                <button className="boton boton-linea text-sm">Guardar</button>
              </form>
              {l.estado !== 'vendido' && l.estado !== 'separado' && <form action={acc.quitarLote.bind(null, id, l.id, `?p=${pr.id}`)} className="mt-2"><button className="text-xs text-suave underline">Quitar este lote del proyecto</button></form>}
            </details></div>}
        </aside>
      </div>
    </>);
  }

  async function Vender() {
    const [lotes, { data: contactos }] = await Promise.all([cargarLotes(sb, id), sb.from('contactos').select('id, nombre, wa_id, canal, aliado_id').eq('negocio_id', id).not('nombre', 'is', null).order('ultimo_mensaje_at', { ascending: false, nullsFirst: false }).limit(300)]);
    const l = lotes.find((x) => x.id === q.l), pr = proyectos.find((x) => x.id === l?.proyecto_id);
    if (!l || !pr) return <p className="tarjeta p-5">Elige un lote en el <Link href="?" className="underline">plano</Link>.</p>;
    if (l.estado !== 'disponible') return <p className="tarjeta p-5">El lote {l.etiqueta} ya no está disponible. <Link href={`?p=${pr.id}&l=${l.id}`} className="underline">Volver al plano</Link></p>;
    const hoy = hoyBogota(), activos = (als ?? []).filter((a) => a.activo);
    return (
      <form action={acc.separarLote.bind(null, id)} className="tarjeta grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="lote_id" value={l.id} />
        <div className="sm:col-span-2 lg:col-span-4"><h2 className="text-2xl">Separar el lote {l.etiqueta} de {pr.nombre}</h2><p className="text-sm text-suave">{l.area} m² · {pesos(l.precio)}. Se aparta el lote y quedan listos el plan de cuotas, la promesa para firmar y las comisiones.</p></div>
        <h3 className="text-lg sm:col-span-2 lg:col-span-4">Comprador</h3>
        <label className="sm:col-span-2"><span className="etiqueta">Cliente del CRM</span><select name="contacto_id" className="campo"><option value="">Cliente nuevo</option>{(contactos ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.canal === 'whatsapp' ? ` · +${c.wa_id}` : ''}{c.aliado_id ? ` · lo trajo ${vendedor(c.aliado_id)}` : ''}</option>)}</select></label>
        <label><span className="etiqueta">Nombre completo (como va en la promesa)</span><input name="nombre" className="campo" /></label>
        <label><span className="etiqueta">Celular (si es nuevo)</span><input name="telefono" inputMode="tel" className="campo" placeholder="310 555 0101" /></label>
        <label><span className="etiqueta">Documento</span><input name="documento" className="campo" /></label>
        <label><span className="etiqueta">Correo</span><input name="correo" type="email" className="campo" /></label>
        <h3 className="text-lg sm:col-span-2 lg:col-span-4">Plan de pagos</h3>
        <label><span className="etiqueta">Descuento</span><input name="descuento" type="number" min={0} defaultValue={0} className="campo" /></label>
        <label><span className="etiqueta">Separación (se paga hoy)</span><input name="separacion" type="number" min={0} defaultValue={Number(pr.separacion)} className="campo" /></label>
        <label><span className="etiqueta">Cuota inicial total (incluye la separación)</span><input name="inicial" type="number" min={0} defaultValue={Math.round((l.precio * Number(pr.inicial_pct)) / 100)} className="campo" /></label>
        <label><span className="etiqueta">Fecha de la cuota inicial</span><input name="fecha_inicial" type="date" min={hoy} defaultValue={sumarMeses(hoy, 1)} required className="campo" /></label>
        <label><span className="etiqueta">Número de cuotas (0 = de contado)</span><input name="cuotas" type="number" min={0} max={240} defaultValue={pr.cuotas_max} className="campo" /></label>
        <label><span className="etiqueta">Interés mensual (%)</span><input name="interes" type="number" min={0} max={5} step="any" defaultValue={Number(pr.interes_mensual_pct)} className="campo" /></label>
        <label><span className="etiqueta">Primera cuota</span><input name="primera_cuota" type="date" min={hoy} defaultValue={sumarMeses(hoy, 2)} required className="campo" /></label>
        <label><span className="etiqueta">Fecha de escritura</span><input name="fecha_escritura" type="date" min={hoy} className="campo" /></label>
        <h3 className="text-lg sm:col-span-2 lg:col-span-4">Quién gana comisión</h3>
        {activos.length ? [0, 1, 2].map((i) => <div key={i} className="flex gap-2 sm:col-span-2 lg:col-span-4 lg:max-w-xl"><select name="vendedor" aria-label={`Vendedor ${i + 1}`} className="campo"><option value="">{i ? 'Otra persona (opcional)' : 'Sin vendedor'}</option>{activos.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select><input name="vendedor_pct" type="number" min={0} max={100} step="any" placeholder="% (vacío = su regla)" aria-label={`Porcentaje ${i + 1}`} className="campo max-w-52" /></div>)
          : <p className="text-sm text-suave sm:col-span-2 lg:col-span-4">Agrega a tus vendedores en <Link href={`/panel/${id}/aliados`} className="underline">Aliados y referidos</Link>.</p>}
        <div className="sm:col-span-2 lg:col-span-4"><button className="boton boton-primario">Separar lote y crear la promesa</button></div>
      </form>);
  }

  async function Ventas() {
    const todas = await cargarVentas(sb, id), vig = todas.filter((x) => x.estado !== 'anulada');
    const lista = q.e === 'mora' ? vig.filter((x) => x.cartera.mora > 0) : q.e === 'anulada' ? todas.filter((x) => x.estado === 'anulada') : vig;
    const suma = (f: (x: (typeof vig)[number]) => number) => vig.reduce((s, x) => s + f(x), 0);
    return (<>
      <div className="grid gap-4 sm:grid-cols-4"><Cifra t="Vendido" v={pesos(suma((x) => x.cartera.total))} nota={`${vig.length} ventas`} /><Cifra t="Recaudado" v={pesos(suma((x) => x.cartera.pagado))} /><Cifra t="Cartera por cobrar" v={pesos(suma((x) => x.cartera.saldo))} /><Cifra t="En mora" v={pesos(suma((x) => x.cartera.mora))} alerta={suma((x) => x.cartera.mora) > 0} nota={`${vig.filter((x) => x.cartera.mora > 0).length} clientes`} /></div>
      <section className="tarjeta overflow-x-auto p-5">
        <nav className="mb-3 flex gap-2 text-sm">{[['', 'Vigentes'], ['mora', 'En mora'], ['anulada', 'Anuladas']].map(([k, t]) => <Link key={k} href={`?v=ventas${k ? `&e=${k}` : ''}`} className={`chip ${(q.e ?? '') === k ? 'bg-primario text-white' : ''}`}>{t}</Link>)}</nav>
        <table className="w-full min-w-[820px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Lote</th><th>Comprador</th><th>Vendió</th><th>Total</th><th>Pagado</th><th>Saldo</th><th>Próxima cuota</th><th>Estado</th></tr></thead>
          <tbody>{lista.map((x) => (
            <tr key={x.id} className="border-t border-borde"><td className="py-2"><Link href={`/panel/${id}/lotes/venta/${x.id}`} className="font-medium underline">{x.lote}</Link><p className="text-xs text-suave">{x.proyecto}</p></td><td>{x.cliente}</td><td>{x.comisiones.map((c) => vendedor(c.aliado_id)).join(', ') || '—'}</td>
              <td>{pesos(x.cartera.total)}</td><td>{pesos(x.cartera.pagado)}</td><td>{pesos(x.cartera.saldo)}</td>
              <td>{x.estado !== 'anulada' && x.cartera.proxima ? <>{pesos(x.cartera.proxima.falta)}<p className={`text-xs ${x.cartera.mora ? 'text-red-500' : 'text-suave'}`}>{x.cartera.mora ? `${x.cartera.diasMora} días de mora` : x.cartera.proxima.vence}</p></> : '—'}</td>
              <td><span className="chip">{ESTADO[x.estado]}</span>{!x.firmada && x.estado !== 'anulada' && <p className="text-xs text-suave">sin firmar</p>}</td></tr>))}</tbody></table>
        {!lista.length && <p className="text-sm text-suave">No hay ventas en esta vista.</p>}
      </section>
    </>);
  }

  async function Comisiones() {
    const [ventas, { data: reglas }] = await Promise.all([cargarVentas(sb, id), sb.from('reglas_comision').select('*').eq('negocio_id', id).order('created_at')]);
    const filas = ventas.flatMap((x) => x.comisiones.map((c) => ({ x, c })));
    const personas = [...new Set(filas.map((f) => f.c.aliado_id))].map((a) => { const m = filas.filter((f) => f.c.aliado_id === a), s = (k: 'valor' | 'liberado' | 'pagado') => m.reduce((t, f) => t + f.c[k], 0); return { a, ventas: m.filter((f) => f.x.estado !== 'anulada').length, total: s('valor'), ganado: s('liberado'), pagado: s('pagado') }; }).sort((a, b) => b.total - a.total);
    return (<>
      <section className="tarjeta overflow-x-auto p-5"><h2 className="text-xl">Cuánto gana cada persona</h2>
        <table className="mt-2 w-full min-w-[680px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Vendedor</th><th>Ventas</th><th>Comisión total</th><th>Ya ganada</th><th>Pagada</th><th>Por pagar</th><th /></tr></thead>
          <tbody>{personas.map((p) => <tr key={p.a} className="border-t border-borde"><td className="py-2 font-medium">{vendedor(p.a)}</td><td>{p.ventas}</td><td>{pesos(p.total)}</td><td>{pesos(p.ganado)}</td><td>{pesos(p.pagado)}</td><td className="font-semibold">{pesos(p.ganado - p.pagado)}</td><td><Link href={`/aliado/${(als ?? []).find((a) => a.id === p.a)?.token_portal}`} target="_blank" className="text-xs underline">Su portal</Link></td></tr>)}</tbody></table>
        {!personas.length && <p className="text-sm text-suave">Cuando separes un lote con vendedor, su comisión aparece aquí.</p>}
        <p className="mt-3 text-xs text-suave">Los vendedores se crean en <Link href={`/panel/${id}/aliados`} className="underline">Aliados y referidos</Link>.</p></section>
      {!!filas.length && <section className="tarjeta overflow-x-auto p-5"><h2 className="text-xl">Detalle por venta</h2>
        <table className="mt-2 w-full min-w-[680px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Lote</th><th>Comprador</th><th>Vendedor</th><th>Regla</th><th>Comisión</th><th>Ya ganada</th></tr></thead>
          <tbody>{filas.map(({ x, c }) => <tr key={c.id} className={`border-t border-borde ${x.estado === 'anulada' ? 'opacity-50' : ''}`}><td className="py-2"><Link href={`/panel/${id}/lotes/venta/${x.id}`} className="underline">{x.lote}</Link></td><td>{x.cliente}{x.estado === 'anulada' ? ' (anulada)' : ''}</td><td>{vendedor(c.aliado_id)}</td><td className="text-xs text-suave">{c.detalle}</td><td>{pesos(c.valor)}</td><td>{pesos(c.liberado)}</td></tr>)}</tbody></table></section>}
      <section className="tarjeta p-5"><h2 className="text-xl">Reglas de comisión</h2>
        <p className="text-sm text-suave">Gana la más específica: vendedor y proyecto, luego vendedor, luego proyecto, luego general. Sin regla se usa el porcentaje del vendedor en Aliados, y se gana a medida que el cliente paga. Cambiar una regla no afecta las ventas ya hechas.</p>
        <ul className="mt-3 space-y-1 text-sm">{(reglas ?? []).map((r) => <li key={r.id} className="flex flex-wrap gap-2"><span><b>{r.tipo === 'pct' ? `${Number(r.valor)} %` : pesos(Number(r.valor))}</b> · {r.aliado_id ? vendedor(r.aliado_id) : 'todos los vendedores'} · {r.proyecto_id ? proyectos.find((p) => p.id === r.proyecto_id)?.nombre : 'todos los proyectos'} · {textoLiberacion(r.liberacion as Liberacion)}</span><form action={acc.borrarRegla.bind(null, id, r.id)}><button className="text-xs text-suave underline">Borrar</button></form></li>)}</ul>
        <form action={acc.guardarRegla.bind(null, id)} className="mt-4 grid gap-3 sm:grid-cols-3">
          <label><span className="etiqueta">Vendedor</span><select name="aliado_id" className="campo"><option value="">Todos</option>{(als ?? []).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select></label>
          <label><span className="etiqueta">Proyecto</span><select name="proyecto_id" className="campo"><option value="">Todos</option>{proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
          <div className="flex gap-2"><label className="w-full"><span className="etiqueta">Comisión</span><input name="valor" type="number" min={0} step="any" required className="campo" /></label><label className="w-full"><span className="etiqueta">En</span><select name="tipo" className="campo"><option value="pct">% del precio</option><option value="fijo">pesos por lote</option></select></label></div>
          <label><span className="etiqueta">Cuándo se gana</span><select name="liberacion" className="campo"><option value="proporcional">A medida que el cliente paga</option><option value="hitos">Por hitos de pago</option><option value="firma">Toda al firmar la promesa</option></select></label>
          <label className="sm:col-span-2"><span className="etiqueta">Hitos (% pagado : % que se libera)</span><input name="hitos" className="campo" placeholder="30:50, 100:100" /></label>
          <button className="boton boton-primario">Guardar regla</button>
        </form></section>
    </>);
  }

  async function Liquidaciones() {
    const cfg = await configLotes(sb, id), hoy = hoyBogota();
    const { data: liqs } = await sb.from('liquidaciones_comision').select('*').eq('negocio_id', id).order('hasta', { ascending: false }).limit(200);
    const pend = (liqs ?? []).filter((l) => l.estado === 'pendiente');
    return (<>
      <div className="grid gap-4 sm:grid-cols-3"><Cifra t="Por pagar" v={pesos(pend.reduce((s, l) => s + Number(l.neto), 0))} nota={`${pend.length} liquidaciones`} /><Cifra t="Pagado" v={pesos((liqs ?? []).filter((l) => l.estado === 'pagada').reduce((s, l) => s + Number(l.neto), 0))} /><Cifra t="Último corte" v={ultimoCorte(cfg.periodicidad, hoy)} nota={`Se arma solo cada ${cfg.periodicidad === 'mensual' ? 'mes' : 'quincena'}`} /></div>
      <form action={acc.liquidar.bind(null, id)} className="tarjeta flex flex-wrap items-end gap-3 p-5"><label><span className="etiqueta">Liquidar lo ganado hasta</span><input type="date" name="hasta" max={hoy} defaultValue={hoy} className="campo" /></label><button className="boton boton-primario">Liquidar ahora</button><p className="text-xs text-suave">Cada peso se liquida una sola vez, aunque hagas cortes seguidos.</p></form>
      <section className="tarjeta overflow-x-auto p-5"><table className="w-full min-w-[720px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Vendedor</th><th>Hasta</th><th>Comisión</th><th>Retención</th><th>A pagar</th><th>Estado</th><th /></tr></thead>
        <tbody>{(liqs ?? []).map((l) => <tr key={l.id} className={`border-t border-borde ${l.estado === 'anulada' ? 'opacity-50' : ''}`}><td className="py-2 font-medium">{vendedor(l.aliado_id)}</td><td>{l.hasta}</td><td>{pesos(Number(l.bruto))}</td><td>{pesos(Number(l.retencion))}</td><td className="font-semibold">{pesos(Number(l.neto))}</td><td><span className="chip">{l.estado}</span></td>
          <td>{l.estado === 'pendiente' && <div className="flex gap-3 py-1"><form action={acc.pagarLiq.bind(null, id, l.id)} className="flex gap-1"><select name="metodo" aria-label="Medio de pago" className="campo py-1 text-xs"><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option><option value="otro">Otro</option></select><button className="boton boton-linea py-1 text-xs">Pagada</button></form><form action={acc.anularLiq.bind(null, id, l.id)}><button className="py-2 text-xs text-suave underline">Anular</button></form></div>}</td></tr>)}</tbody></table>
        {!liqs?.length && <p className="text-sm text-suave">Aún no hay liquidaciones.</p>}</section>
    </>);
  }

  async function Ajustes() {
    const pr = proyectos.find((x) => x.id === q.p) ?? null;
    const [cfg, sedes, lotes, { data: plantillas }] = await Promise.all([configLotes(sb, id), sedesDe(sb, id), pr ? cargarLotes(sb, id, pr.id) : Promise.resolve([]), modulos.has('contratos') ? sb.from('plantillas_contrato').select('id, nombre').eq('negocio_id', id).order('nombre') : Promise.resolve({ data: [] as { id: string; nombre: string }[] })]);
    return (<>
      <nav className="flex flex-wrap gap-2 text-sm"><Link href="?v=ajustes" className={`chip ${!pr ? 'bg-primario text-white' : ''}`}>Proyecto nuevo y ajustes</Link>{proyectos.map((x) => <Link key={x.id} href={`?v=ajustes&p=${x.id}`} className={`chip ${pr?.id === x.id ? 'bg-primario text-white' : ''}`}>{x.nombre}</Link>)}</nav>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <form key={pr?.id ?? 'nuevo'} action={acc.guardarProyecto.bind(null, id)} className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">{pr ? pr.nombre : 'Proyecto nuevo'}</h2><input type="hidden" name="id" value={pr?.id ?? ''} />
          <label><span className="etiqueta">Nombre</span><input name="nombre" required defaultValue={pr?.nombre} className="campo" /></label>
          {pr ? <input type="hidden" name="sede_id" value={pr.sede_id} /> : <label><span className="etiqueta">Sede que lo vende</span><select name="sede_id" className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>}
          <label className="sm:col-span-2"><span className="etiqueta">Ubicación</span><input name="ubicacion" defaultValue={pr?.ubicacion ?? ''} className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">Descripción para los clientes</span><textarea name="descripcion" rows={2} defaultValue={pr?.descripcion ?? ''} className="campo" /></label>
          <label><span className="etiqueta">Matrícula inmobiliaria</span><input name="matricula" defaultValue={pr?.matricula ?? ''} className="campo" /></label>
          <label><span className="etiqueta">Notaría de la escritura</span><input name="notaria" defaultValue={pr?.notaria ?? ''} className="campo" /></label>
          <label><span className="etiqueta">Valor de la separación</span><input name="separacion" type="number" min={0} defaultValue={pr?.separacion ?? 1000000} className="campo" /></label>
          <label><span className="etiqueta">Cuota inicial mínima (%)</span><input name="inicial_pct" type="number" min={0} max={100} step="any" defaultValue={pr?.inicial_pct ?? 30} className="campo" /></label>
          <label><span className="etiqueta">Máximo de cuotas mensuales</span><input name="cuotas_max" type="number" min={0} max={240} defaultValue={pr?.cuotas_max ?? 36} className="campo" /></label>
          <label><span className="etiqueta">Interés mensual (%)</span><input name="interes_mensual_pct" type="number" min={0} max={5} step="any" defaultValue={pr?.interes_mensual_pct ?? 0} className="campo" /></label>
          <label className="flex gap-2 text-sm sm:col-span-2"><input type="checkbox" name="publico" defaultChecked={pr?.publico ?? true} />Mostrar en la página pública y que la IA lo ofrezca</label>
          <button className="boton boton-primario">{pr ? 'Guardar' : 'Crear proyecto'}</button>
        </form>
        {pr ? <form action={acc.agregarLotes.bind(null, id, pr.id)} className="tarjeta grid gap-3 p-5"><h2 className="text-xl">Cargar lotes</h2><p className="text-sm text-suave">Una línea por lote o por rango: <b>Manzana | Número | Área en m² | Precio</b>. También puedes pegar las 4 columnas desde Excel. Cada lote queda en el inventario.</p><textarea name="lotes" rows={8} required className="campo font-mono text-sm" placeholder={'A | 1-20 | 120 | 45.000.000\nB | 1 | 150,5 | 58.000.000'} /><button className="boton boton-primario">Agregar lotes</button><p className="text-xs text-suave">{lotes.length} lotes cargados.</p></form>
          : <form action={acc.guardarConfig.bind(null, id)} className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
            <h2 className="text-xl sm:col-span-2">Automatización</h2>
            <label className="sm:col-span-2"><span className="etiqueta">Plantilla de la promesa</span><select name="plantilla_id" defaultValue={cfg.plantilla_id ?? ''} className="campo"><option value="">Promesa base (haz que la revise tu abogado)</option>{(plantillas ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
            <label><span className="etiqueta">Días que dura una separación sin pagar</span><input name="dias_separacion" type="number" min={1} max={90} defaultValue={cfg.dias_separacion} className="campo" /></label>
            <label><span className="etiqueta">Liquidar comisiones</span><select name="periodicidad" defaultValue={cfg.periodicidad} className="campo"><option value="mensual">Cada mes</option><option value="quincenal">Cada quincena</option></select></label>
            <label className="sm:col-span-2"><span className="etiqueta">Plantilla de WhatsApp para cobrar cuotas (nombre en Meta)</span><input name="plantilla_cuota" defaultValue={cfg.plantilla_cuota ?? ''} placeholder="recordatorio_cuota" className="campo" /><span className="text-xs text-suave">Con 5 variables: nombre, lote, valor, fecha y cómo pagar. Sin plantilla no se envían avisos.</span></label>
            <label><span className="etiqueta">Avisar antes (días)</span><input name="dias_antes" type="number" min={0} max={15} defaultValue={cfg.dias_antes} className="campo" /></label>
            <label><span className="etiqueta">En mora, repetir cada (días)</span><input name="dias_mora" type="number" min={1} max={30} defaultValue={cfg.dias_mora} className="campo" /></label>
            <label><span className="etiqueta">Retención a comisiones (%)</span><input name="retencion_pct" type="number" min={0} max={100} step="any" defaultValue={cfg.retencion_pct} className="campo" /><span className="text-xs text-suave">La define tu contador.</span></label>
            <div className="flex items-end"><button className="boton boton-primario">Guardar ajustes</button></div>
            <button formAction={acc.copiarPromesa.bind(null, id)} className="text-left text-sm underline sm:col-span-2">Copiar la promesa base a Contratos para editarla</button>
          </form>}
      </div>
      {pr && <section className="tarjeta p-5"><h2 className="mb-3 text-xl">Dibujar el plano</h2><EditorPlano key={pr.id} lotes={lotes.map(({ id: lid, manzana, etiqueta, estado, poligono }) => ({ id: lid, manzana, etiqueta, estado, poligono }))} plano={pr.plano} subir={acc.subirPlano.bind(null, id, pr.id)} dibujar={acc.dibujarLote.bind(null, id)} /></section>}
    </>);
  }
}
