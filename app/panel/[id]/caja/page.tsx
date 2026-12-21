import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { efectivoEsperado, estadoResultados, saldoCuenta, type Movimiento } from '@/lib/caja';
import { saldo } from '@/lib/contratos';
import { cargarVentas } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Imprimir from '@/components/Imprimir';

const ruta = (id: string) => `/panel/${id}/caja`;
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const CATEGORIAS = { ingreso: ['Ventas', 'Contratos', 'Servicios', 'Otros ingresos'], gasto: ['Arriendo', 'Nómina', 'Servicios públicos', 'Compras', 'Publicidad', 'Transporte', 'Impuestos', 'Otros gastos'] };

async function registrar(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'caja');
  if (!p) return;
  const tipo = String(f.get('tipo'));
  if (!['ingreso', 'gasto', 'deposito'].includes(tipo)) return;
  const valor = Number(f.get('valor')) || 0;
  if (valor <= 0) return;
  await p.sb.from('movimientos_caja').insert({
    negocio_id: negocioId, tipo, valor, categoria: tipo === 'deposito' ? 'Depósito a banco' : String(f.get('categoria') || 'General'),
    metodo: tipo === 'deposito' ? 'efectivo' : String(f.get('metodo') || 'efectivo'), cuenta_id: String(f.get('cuenta_id') || '') || null,
    sede_id: String(f.get('sede_id') || '') || null, fecha: String(f.get('fecha') || hoy()), descripcion: String(f.get('descripcion') || '') || null,
  });
  revalidatePath(ruta(negocioId));
}

async function cerrar(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'caja');
  if (!p) return;
  const fecha = String(f.get('fecha') || hoy()), sede = String(f.get('sede_id') || '') || null;
  let q = p.sb.from('movimientos_caja').select('id, tipo, categoria, valor, metodo, fecha, sede_id').eq('negocio_id', negocioId).eq('fecha', fecha).is('cierre_id', null);
  if (sede) q = q.eq('sede_id', sede);
  const { data: movs } = await q;
  const esperado = efectivoEsperado((movs ?? []) as Movimiento[], fecha, sede);
  const contado = Number(f.get('contado')) || 0;
  const { data: { user } } = await p.sb.auth.getUser();
  const { data: cierre } = await p.sb.from('cierres_caja').insert({ negocio_id: negocioId, sede_id: sede, fecha, esperado, contado, diferencia: contado - esperado, nota: String(f.get('nota') || '') || null, user_id: user?.id ?? null }).select('id').single();
  if (cierre && movs?.length) await p.sb.from('movimientos_caja').update({ cierre_id: cierre.id }).in('id', movs.map((m) => m.id));
  revalidatePath(ruta(negocioId));
}

async function cuenta(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'caja');
  if (!p) return;
  await p.sb.from('cuentas_bancarias').insert({ negocio_id: negocioId, nombre: String(f.get('nombre')), banco: String(f.get('banco') || '') || null, numero: String(f.get('numero') || '') || null, saldo_inicial: Number(f.get('saldo_inicial')) || 0 });
  revalidatePath(ruta(negocioId));
}

async function conciliar(negocioId: string, movId: string, valor: boolean) {
  'use server';
  const p = await conModulo(negocioId, 'caja');
  if (!p) return;
  await p.sb.from('movimientos_caja').update({ conciliado: valor }).eq('id', movId).eq('negocio_id', negocioId);
  revalidatePath(ruta(negocioId));
}

const PESTANAS = [['', 'Caja del día'], ['bancos', 'Bancos y conciliación'], ['cobrar', 'Cuentas por cobrar'], ['resultados', 'Estado de resultados']] as const;

// Cierres de caja, bancos y conciliación, cuentas por cobrar, gastos, depósitos y estado de resultados
export default async function Caja({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; fecha?: string; mes?: string; sede?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'caja');
  if (!activo) return <SinModulo negocioId={id} modulo="caja" />;
  const v = q.v ?? '', fecha = /^\d{4}-\d{2}-\d{2}$/.test(q.fecha ?? '') ? q.fecha! : hoy();
  const mes = /^\d{4}-\d{2}$/.test(q.mes ?? '') ? q.mes! : hoy().slice(0, 7);
  const sedes = await sedesDe(sb, id);
  const sede = q.sede ?? '';
  const { data: cuentas } = await sb.from('cuentas_bancarias').select('*').eq('negocio_id', id).order('nombre');
  const opSede = sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>);
  const opCuenta = (cuentas ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>);
  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-3xl">Caja y finanzas</h1>
        <nav className="flex flex-wrap gap-1 text-sm">{PESTANAS.map(([k, t]) => <Link key={k} href={k ? `?v=${k}` : '?'} className={`rounded-lg px-3 py-1.5 ${v === k ? 'bg-primario text-white' : 'text-suave'}`}>{t}</Link>)}</nav>
      </div>
      {v === '' && await CajaDia()}
      {v === 'bancos' && await Bancos()}
      {v === 'cobrar' && await Cobrar()}
      {v === 'resultados' && await Resultados()}
    </div>
  );

  async function CajaDia() {
    let mq = sb.from('movimientos_caja').select('*, sede:sedes(nombre)').eq('negocio_id', id).eq('fecha', fecha).order('created_at', { ascending: false });
    if (sede) mq = mq.eq('sede_id', sede);
    const [{ data: movs }, { data: cierres }] = await Promise.all([mq, sb.from('cierres_caja').select('*, sede:sedes(nombre)').eq('negocio_id', id).order('fecha', { ascending: false }).limit(10)]);
    const lista = (movs ?? []) as (Movimiento & { id: string; descripcion: string | null; cierre_id: string | null; sede: { nombre: string } | null })[];
    const sum = (t: string) => lista.filter((m) => m.tipo === t).reduce((s, m) => s + Number(m.valor), 0);
    const esperado = efectivoEsperado(lista.filter((m) => !m.cierre_id), fecha, sede || null);
    return (<>
      <form className="no-print flex flex-wrap gap-2"><input type="date" name="fecha" defaultValue={fecha} className="campo w-44" /><select name="sede" defaultValue={sede} className="campo w-44"><option value="">Todas las sedes</option>{opSede}</select><button className="boton boton-linea">Ver</button></form>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="tarjeta p-5"><p className="etiqueta">Ingresos</p><p className="font-serif text-3xl">{pesos(sum('ingreso'))}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Gastos</p><p className="font-serif text-3xl">{pesos(sum('gasto'))}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Depósitos al banco</p><p className="font-serif text-3xl">{pesos(sum('deposito'))}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Efectivo esperado sin cerrar</p><p className="font-serif text-3xl">{pesos(esperado)}</p></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={registrar.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Registrar</h2>
          <label><span className="etiqueta">Tipo</span><select name="tipo" className="campo"><option value="ingreso">Ingreso</option><option value="gasto">Gasto</option><option value="deposito">Depósito de efectivo al banco</option></select></label>
          <label><span className="etiqueta">Valor</span><input name="valor" type="number" min={1} required className="campo" /></label>
          <label><span className="etiqueta">Categoría</span><input name="categoria" list="categorias" className="campo" placeholder="Ventas, Arriendo…" /><datalist id="categorias">{[...CATEGORIAS.ingreso, ...CATEGORIAS.gasto].map((c) => <option key={c} value={c} />)}</datalist></label>
          <label><span className="etiqueta">Medio</span><select name="metodo" className="campo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option><option value="otro">Otro</option></select></label>
          <label><span className="etiqueta">Cuenta (transferencias, tarjeta y depósitos)</span><select name="cuenta_id" className="campo"><option value="">—</option>{opCuenta}</select></label>
          <label><span className="etiqueta">Sede</span><select name="sede_id" className="campo">{opSede}</select></label>
          <label><span className="etiqueta">Fecha</span><input type="date" name="fecha" defaultValue={fecha} className="campo" /></label>
          <label><span className="etiqueta">Descripción</span><input name="descripcion" className="campo" /></label>
          <button className="boton boton-primario">Guardar</button>
        </form>
        <form action={cerrar.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Cierre de caja</h2>
          <p className="text-sm text-suave sm:col-span-2">Cuenta el efectivo y escríbelo: el sistema lo compara con lo esperado y deja registrada la diferencia.</p>
          <label><span className="etiqueta">Fecha</span><input type="date" name="fecha" defaultValue={fecha} className="campo" /></label>
          <label><span className="etiqueta">Sede</span><select name="sede_id" defaultValue={sede} className="campo">{opSede}</select></label>
          <label><span className="etiqueta">Efectivo contado</span><input name="contado" type="number" min={0} required className="campo" /></label>
          <label><span className="etiqueta">Nota</span><input name="nota" className="campo" /></label>
          <button className="boton boton-primario">Cerrar caja</button>
          <ul className="space-y-1 text-xs sm:col-span-2">{(cierres ?? []).map((c) => <li key={c.id}>{c.fecha} · {c.sede?.nombre ?? 'Todas'} · esperado {pesos(Number(c.esperado))} · contado {pesos(Number(c.contado))} · <b className={Number(c.diferencia) ? 'text-red-500' : 'text-exito'}>{Number(c.diferencia) ? `diferencia ${pesos(Number(c.diferencia))}` : 'cuadró'}</b></li>)}</ul>
        </form>
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="mb-2 text-xl">Movimientos del {fecha}</h2>
        <table className="w-full min-w-[640px] text-sm"><tbody>{lista.map((m) => (
          <tr key={m.id} className="border-t border-borde"><td className="py-2"><span className="chip">{m.tipo}</span></td><td>{m.categoria}</td><td>{m.descripcion}</td><td>{m.metodo}</td><td>{m.sede?.nombre}</td><td className={m.tipo === 'gasto' ? 'text-red-500' : ''}>{pesos(Number(m.valor))}</td><td className="text-xs text-suave">{m.cierre_id ? 'cerrado' : ''}</td></tr>))}</tbody></table>
        {!lista.length && <p className="text-sm text-suave">Sin movimientos ese día.</p>}
      </section>
    </>);
  }

  async function Bancos() {
    const { data: movs } = await sb.from('movimientos_caja').select('id, tipo, categoria, valor, metodo, fecha, cuenta_id, conciliado, descripcion').eq('negocio_id', id).not('cuenta_id', 'is', null).order('fecha', { ascending: false }).limit(300);
    const lista = (movs ?? []) as (Movimiento & { id: string; descripcion: string | null; cuenta_id: string })[];
    return (<>
      <div className="grid gap-4 md:grid-cols-3">{(cuentas ?? []).map((c) => (
        <div key={c.id} className="tarjeta p-5"><p className="etiqueta">{c.nombre}{c.banco ? ` · ${c.banco}` : ''}</p><p className="font-serif text-3xl">{pesos(saldoCuenta(c.saldo_inicial, lista, c.id))}</p><p className="text-xs text-suave">Conciliado: {pesos(saldoCuenta(c.saldo_inicial, lista, c.id, true))}</p></div>))}
        <form action={cuenta.bind(null, id)} className="tarjeta grid content-start gap-2 p-5"><h2 className="text-lg">Cuenta nueva</h2><input name="nombre" required placeholder="Ahorros Bancolombia" className="campo" /><input name="banco" placeholder="Banco" className="campo" /><input name="numero" placeholder="Últimos 4 dígitos" className="campo" /><input name="saldo_inicial" type="number" placeholder="Saldo inicial" className="campo" /><button className="boton boton-linea text-sm">Agregar</button></form>
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="text-xl">Conciliación</h2>
        <p className="mb-2 text-sm text-suave">Marca cada movimiento cuando lo veas en el extracto del banco. Lo que quede sin marcar es lo que hay que revisar.</p>
        <table className="w-full min-w-[640px] text-sm"><tbody>{lista.map((m) => (
          <tr key={m.id} className="border-t border-borde"><td className="py-2">{m.fecha}</td><td>{(cuentas ?? []).find((c) => c.id === m.cuenta_id)?.nombre}</td><td>{m.categoria}{m.descripcion ? ` · ${m.descripcion}` : ''}</td><td className={m.tipo === 'gasto' ? 'text-red-500' : ''}>{m.tipo === 'gasto' ? '−' : '+'}{pesos(Number(m.valor))}</td>
            <td><form action={conciliar.bind(null, id, m.id, !m.conciliado)}><button className={`chip ${m.conciliado ? 'bg-exito text-white' : ''}`}>{m.conciliado ? 'Conciliado' : 'Marcar'}</button></form></td></tr>))}</tbody></table>
      </section>
    </>);
  }

  async function Cobrar() {
    const [ventasLotes, { data: contratos }, { data: abonos }, { data: cobros }] = await Promise.all([
      modulos.has('lotes') ? cargarVentas(sb, id) : Promise.resolve([]),
      modulos.has('contratos') ? sb.from('contratos').select('id, numero, cliente_nombre, cliente_telefono, valor, created_at').eq('negocio_id', id).in('estado', ['enviado', 'firmado']) : Promise.resolve({ data: [] as never[] }),
      modulos.has('contratos') ? sb.from('abonos').select('contrato_id, valor').eq('negocio_id', id) : Promise.resolve({ data: [] as never[] }),
      sb.from('cobros_chat').select('*, contacto:contactos(nombre, wa_id)').eq('negocio_id', id).eq('estado', 'pendiente'),
    ]);
    // Los lotes se cobran por cuotas: la antigüedad cuenta desde la cuota más vieja sin pagar, no desde el contrato
    const deLotes = new Set(ventasLotes.map((v) => v.contrato_id)), vigentes = ventasLotes.filter((v) => v.estado !== 'anulada');
    const comisiones = vigentes.flatMap((v) => v.comisiones), porPagar = ventasLotes.flatMap((v) => v.comisiones).reduce((s, c) => s + c.liberado - c.pagado, 0), porGanar = comisiones.reduce((s, c) => s + c.valor - c.liberado, 0);
    const filas = [
      ...vigentes.map((v) => ({ k: v.id, quien: v.cliente, que: `Lote ${v.lote}, ${v.proyecto}${v.cartera.mora ? ` · en mora ${pesos(v.cartera.mora)}` : ''}`, valor: v.cartera.saldo, desde: v.cartera.proxima ? `${v.cartera.proxima.vence}T05:00:00Z` : v.created_at, link: `/panel/${id}/lotes/venta/${v.id}` })),
      ...(contratos ?? []).filter((c) => !deLotes.has(c.id)).map((c) => ({ k: c.id, quien: c.cliente_nombre, que: `Contrato ${c.numero}`, valor: saldo(c.valor, (abonos ?? []).filter((a) => a.contrato_id === c.id)), desde: c.created_at, link: `/panel/${id}/contratos/${c.id}` })),
      ...(cobros ?? []).filter((c) => !c.venta_lote_id).map((c) => { const k = c.contacto as unknown as { nombre: string | null; wa_id: string } | null; return { k: c.id, quien: k?.nombre ?? `+${k?.wa_id}`, que: `Enlace de pago · ${c.descripcion ?? ''}`, valor: Number(c.valor), desde: c.created_at, link: c.url as string | null }; }),
    ].filter((f) => f.valor > 0).sort((a, b) => a.desde.localeCompare(b.desde));
    const dias = (d: string) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 864e5));
    const rango = (a: number, b: number) => filas.filter((f) => dias(f.desde) >= a && dias(f.desde) < b).reduce((s, f) => s + f.valor, 0);
    return (<>
      <div className="grid gap-4 sm:grid-cols-4">{[['0 a 30 días', rango(0, 30)], ['31 a 60 días', rango(30, 60)], ['61 a 90 días', rango(60, 90)], ['Más de 90 días', rango(90, 1e5)]].map(([t, x]) => <div key={t as string} className="tarjeta p-5"><p className="etiqueta">{t}</p><p className="font-serif text-3xl">{pesos(x as number)}</p></div>)}</div>
      {modulos.has('lotes') && <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="etiqueta">Comisiones por pagar</p><p className="font-serif text-3xl">{pesos(porPagar)}</p><Link href={`/panel/${id}/lotes?v=liquidaciones`} className="text-xs underline">Ver liquidaciones</Link></div>
        <div className="tarjeta p-5"><p className="etiqueta">Comisiones que se ganarán al pagar los clientes</p><p className="font-serif text-3xl">{pesos(porGanar)}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Cuotas de lotes en mora</p><p className="font-serif text-3xl">{pesos(vigentes.reduce((s, v) => s + v.cartera.mora, 0))}</p></div>
      </div>}
      <section className="tarjeta overflow-x-auto p-5"><table className="w-full min-w-[560px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Cliente</th><th>Concepto</th><th>Saldo</th><th>Días</th></tr></thead>
        <tbody>{filas.map((f) => <tr key={f.k} className="border-t border-borde"><td className="py-2">{f.quien}</td><td>{f.link ? <Link href={f.link} className="underline">{f.que}</Link> : f.que}</td><td>{pesos(f.valor)}</td><td>{dias(f.desde)}</td></tr>)}</tbody></table>
        {!filas.length && <p className="text-sm text-suave">No hay cuentas por cobrar.</p>}</section>
    </>);
  }

  async function Resultados() {
    const [a, m] = mes.split('-').map(Number);
    const fin = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    const { data: movs } = await sb.from('movimientos_caja').select('tipo, categoria, valor, metodo, fecha').eq('negocio_id', id).gte('fecha', `${mes}-01`).lte('fecha', fin);
    const r = estadoResultados((movs ?? []) as Movimiento[]);
    const fila = (k: string, x: number) => <tr key={k} className="border-t border-borde"><td className="py-1.5">{k}</td><td className="text-right">{pesos(x)}</td></tr>;
    return (<>
      <form className="no-print flex gap-2"><input type="hidden" name="v" value="resultados" /><input type="month" name="mes" defaultValue={mes} className="campo w-44" /><button className="boton boton-linea">Ver</button><Imprimir texto="Descargar PDF" /></form>
      <section className="tarjeta max-w-2xl p-6">
        <h2 className="text-2xl">Estado de resultados · {mes}</h2>
        <table className="mt-4 w-full text-sm"><tbody>
          <tr><td className="pt-2 font-semibold">Ingresos</td><td /></tr>{Object.entries(r.ingresos).map(([k, x]) => fila(k, x))}
          <tr className="border-t-2 border-texto font-semibold"><td className="py-1.5">Total ingresos</td><td className="text-right">{pesos(r.totalIngresos)}</td></tr>
          <tr><td className="pt-4 font-semibold">Gastos</td><td /></tr>{Object.entries(r.gastos).map(([k, x]) => fila(k, x))}
          <tr className="border-t-2 border-texto font-semibold"><td className="py-1.5">Total gastos</td><td className="text-right">{pesos(r.totalGastos)}</td></tr>
          <tr className="border-t-2 border-texto text-lg font-semibold"><td className="py-2">Utilidad</td><td className={`text-right ${r.utilidad < 0 ? 'text-red-500' : 'text-exito'}`}>{pesos(r.utilidad)} ({r.margen} %)</td></tr>
        </tbody></table>
        <p className="mt-3 text-xs text-suave">Con base en los movimientos registrados en caja. No reemplaza la contabilidad formal.</p>
      </section>
    </>);
  }
}
