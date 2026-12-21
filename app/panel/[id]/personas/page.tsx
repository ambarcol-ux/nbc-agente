import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { CONTRATO_LABORAL, TIPOS_HORAS, horasAsistencia, liquidar, type Empleado, type Novedad } from '@/lib/nomina';
import { marcar as marcarJornada, verificarPin } from '@/lib/marcacion';
import { hashPin, pinValido } from '@/lib/pin';
import { registrarEnCaja } from '@/lib/caja';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Imprimir from '@/components/Imprimir';

const ruta = (id: string) => `/panel/${id}/personas`;
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const CONTRATOS: Record<string, string> = { indefinido: 'Término indefinido', fijo: 'Término fijo', obra: 'Obra o labor', aprendizaje: 'Aprendizaje', prestacion: 'Prestación de servicios' };
const NOVEDADES: Record<string, string> = { vacaciones: 'Vacaciones (días)', incapacidad: 'Incapacidad (días)', licencia_remunerada: 'Licencia remunerada (días)', licencia_no_remunerada: 'Licencia no remunerada (días)', hora_extra: 'Horas extra diurnas', hora_extra_nocturna: 'Horas extra nocturnas', hora_extra_dominical: 'Horas extra dominicales diurnas', hora_extra_nocturna_dominical: 'Horas extra dominicales nocturnas', recargo_nocturno: 'Horas con recargo nocturno', recargo_dominical: 'Horas con recargo dominical o festivo', bonificacion: 'Bonificación ($)', descuento: 'Descuento ($)' };

/** Periodo: quincena 1 (1-15), quincena 2 (16-fin) o mes completo. */
function periodo(p: string) {
  const [mes, q] = (p || `${hoy().slice(0, 7)}-m`).split(/-(?=[12m]$)/);
  const [a, m] = mes.split('-').map(Number);
  const fin = new Date(Date.UTC(a, m, 0)).getUTCDate();
  if (q === '1') return { mes, q, inicio: `${mes}-01`, fin: `${mes}-15`, dias: 15 };
  if (q === '2') return { mes, q, inicio: `${mes}-16`, fin: `${mes}-${fin}`, dias: 15 };
  return { mes, q: 'm', inicio: `${mes}-01`, fin: `${mes}-${fin}`, dias: 30 };
}

async function guardarEmpleado(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'personas');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || '').trim(), documento: String(f.get('documento') || '') || null, cargo: String(f.get('cargo') || '') || null, telefono: String(f.get('telefono') || '') || null, correo: String(f.get('correo') || '') || null,
    salario: Number(f.get('salario')) || 0, tipo_contrato: String(f.get('tipo_contrato') || 'indefinido'), inicio: String(f.get('inicio') || hoy()), fin: String(f.get('fin') || '') || null, sede_id: String(f.get('sede_id') || '') || null, activo: f.get('activo') !== 'off' } as Record<string, unknown>;
  if (!fila.nombre) return;
  // El PIN solo se escribe (como hash): vacío deja el actual, y la casilla lo quita
  const pin = String(f.get('pin') || '').trim();
  if (pin) { if (!pinValido(pin)) throw new Error('El PIN debe tener de 4 a 8 números'); fila.pin = hashPin(pin); }
  else if (f.get('quitar_pin') === 'on' || !id) fila.pin = null;
  if (id) await p.sb.from('empleados').update(fila).eq('id', id).eq('negocio_id', negocioId); else await p.sb.from('empleados').insert({ ...fila, negocio_id: negocioId });
  revalidatePath(ruta(negocioId));
}

async function marcar(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'personas');
  if (!p) return;
  const { data: e } = await p.sb.from('empleados').select('id, pin, sede_id').eq('id', String(f.get('empleado_id'))).eq('negocio_id', negocioId).single();
  if (!e) throw new Error('PIN incorrecto');
  if (e.pin) { const err = await verificarPin(p.sb, negocioId, e, String(f.get('pin') || ''), e.sede_id); if (err) throw new Error(err); }
  await marcarJornada(p.sb, { negocioId, empleadoId: e.id, sedeId: null, origen: 'panel' });
  revalidatePath(ruta(negocioId));
}

async function novedad(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'personas');
  if (!p) return;
  const tipo = String(f.get('tipo')), cantidad = Number(f.get('cantidad')) || 0;
  if (!NOVEDADES[tipo] || cantidad <= 0) return;
  const enHoras = TIPOS_HORAS.includes(tipo), enPesos = ['bonificacion', 'descuento'].includes(tipo);
  await p.sb.from('novedades_nomina').insert({ negocio_id: negocioId, empleado_id: String(f.get('empleado_id')), tipo, desde: String(f.get('desde') || hoy()), hasta: String(f.get('hasta') || '') || null,
    dias: !enHoras && !enPesos ? cantidad : null, horas: enHoras ? cantidad : null, valor: enPesos ? cantidad : null, nota: String(f.get('nota') || '') || null });
  revalidatePath(ruta(negocioId));
}

async function guardarNomina(negocioId: string, per: string, pagar: boolean) {
  'use server';
  const p = await conModulo(negocioId, 'personas');
  if (!p) return;
  const pr = periodo(per);
  const [{ data: emps }, { data: novs }] = await Promise.all([
    p.sb.from('empleados').select('id, nombre, salario, tipo_contrato').eq('negocio_id', negocioId).eq('activo', true),
    p.sb.from('novedades_nomina').select('empleado_id, tipo, desde, dias, horas, valor').eq('negocio_id', negocioId).gte('desde', pr.inicio).lte('desde', pr.fin),
  ]);
  const detalle = (emps ?? []).map((e) => liquidar(e as Empleado, (novs ?? []) as Novedad[], pr.dias));
  const total = detalle.reduce((s, l) => s + l.neto, 0);
  const { data: ya } = await p.sb.from('nominas').select('id, estado').eq('negocio_id', negocioId).eq('inicio', pr.inicio).eq('fin', pr.fin).maybeSingle();
  if (ya?.estado === 'pagada') return;
  const fila = { detalle, total, ...(pagar ? { estado: 'pagada', pagada_at: new Date().toISOString() } : {}) };
  if (ya) await p.sb.from('nominas').update(fila).eq('id', ya.id); else await p.sb.from('nominas').insert({ ...fila, negocio_id: negocioId, inicio: pr.inicio, fin: pr.fin });
  if (pagar && total > 0) await registrarEnCaja(p.sb, negocioId, p.modulos.has('caja'), { tipo: 'gasto', categoria: 'Nómina', valor: total, metodo: 'transferencia', descripcion: `Nómina ${pr.inicio} a ${pr.fin}`, origen: 'nomina' });
  revalidatePath(ruta(negocioId));
}

const PEST = [['', 'Equipo'], ['asistencia', 'Asistencia'], ['novedades', 'Vacaciones, incapacidades y novedades'], ['nomina', 'Nómina']] as const;

// Asistencia, nómina, contratos laborales, vacaciones e incapacidades
export default async function Personas({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; p?: string; contrato?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const { sb, activo, negocio, modulos } = await guardia(id, 'personas');
  if (!activo) return <SinModulo negocioId={id} modulo="personas" />;
  const v = q.v ?? '';
  const [sedes, { data: emps }] = await Promise.all([sedesDe(sb, id), sb.from('empleados').select('*').eq('negocio_id', id).order('activo', { ascending: false }).order('nombre')]);
  const empleados = emps ?? [];
  const activos = empleados.filter((e) => e.activo);
  const opEmp = activos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>);

  if (q.contrato) {
    const e = empleados.find((x) => x.id === q.contrato);
    const { data: nit } = await sb.from('negocios').select('nit, razon_social').eq('id', id).single();
    if (e) return (
      <div className="space-y-4"><div className="no-print flex gap-3"><Link href={ruta(id)} className="text-sm text-suave">← Personas</Link><Imprimir texto="Descargar PDF" /></div>
        <article className="tarjeta whitespace-pre-line bg-white p-8 text-[15px] leading-relaxed text-slate-900">{CONTRATO_LABORAL({ negocio: nit?.razon_social || negocio?.nombre || '', nit: nit?.nit ?? '', nombre: e.nombre, documento: e.documento ?? '', cargo: e.cargo ?? '', salario: pesos(Number(e.salario)), inicio: e.inicio, fin: e.fin, tipo: e.tipo_contrato })}
          <div className="mt-12 grid grid-cols-2 gap-8 text-sm"><p className="border-t border-slate-400 pt-1">El empleador</p><p className="border-t border-slate-400 pt-1">{e.nombre}</p></div></article></div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-3xl">Personas</h1>
        <nav className="flex flex-wrap gap-1 text-sm">{PEST.map(([k, t]) => <Link key={k} href={k ? `?v=${k}` : '?'} className={`rounded-lg px-3 py-1.5 ${v === k ? 'bg-primario text-white' : 'text-suave'}`}>{t}</Link>)}</nav>
      </div>
      {v === '' && (<>
        <section className="tarjeta overflow-x-auto p-5">
          <table className="w-full min-w-[720px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Persona</th><th>Cargo</th><th>Contrato</th><th>Salario</th><th>Sede</th><th /></tr></thead>
            <tbody>{empleados.map((e) => (
              <tr key={e.id} className={`border-t border-borde align-top ${e.activo ? '' : 'opacity-50'}`}><td className="py-2"><details><summary className="cursor-pointer font-medium">{e.nombre}</summary><FormEmpleado e={e} /></details><p className="text-xs text-suave">{e.documento}</p></td>
                <td>{e.cargo}</td><td>{CONTRATOS[e.tipo_contrato]}<p className="text-xs text-suave">desde {e.inicio}{e.fin ? ` hasta ${e.fin}` : ''}</p></td><td>{pesos(Number(e.salario))}</td><td>{sedes.find((s) => s.id === e.sede_id)?.nombre}</td>
                <td><Link href={`?contrato=${e.id}`} className="text-xs underline">Contrato laboral</Link></td></tr>))}</tbody></table>
        </section>
        <details className="tarjeta p-5" open={!empleados.length}><summary className="cursor-pointer text-xl">Persona nueva</summary><FormEmpleado /></details>
      </>)}
      {v === 'asistencia' && (modulos.has('asistencia')
        ? <p className="tarjeta p-5 text-sm">La asistencia se lleva en el módulo <Link href={`/panel/${id}/asistencia`} className="underline">Asistencia y horas extra</Link>: QR por sede, horarios, llegadas tarde y horas extra con aprobación que pasan solas a la nómina.</p>
        : await Asistencia())}
      {v === 'novedades' && await Novedades()}
      {v === 'nomina' && await Nomina()}
    </div>
  );

  function FormEmpleado({ e }: { e?: (typeof empleados)[number] }) {
    return (
      <form action={guardarEmpleado.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-3">
        <input type="hidden" name="id" value={e?.id ?? ''} />
        <label><span className="etiqueta">Nombre</span><input name="nombre" defaultValue={e?.nombre} required className="campo" /></label>
        <label><span className="etiqueta">Documento</span><input name="documento" defaultValue={e?.documento ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Cargo</span><input name="cargo" defaultValue={e?.cargo ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Celular</span><input name="telefono" defaultValue={e?.telefono ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Correo</span><input name="correo" defaultValue={e?.correo ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Salario mensual</span><input name="salario" type="number" defaultValue={e?.salario ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Contrato</span><select name="tipo_contrato" defaultValue={e?.tipo_contrato ?? 'indefinido'} className="campo">{Object.entries(CONTRATOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label><span className="etiqueta">Inicio</span><input name="inicio" type="date" defaultValue={e?.inicio} className="campo" /></label>
        <label><span className="etiqueta">Fin (término fijo)</span><input name="fin" type="date" defaultValue={e?.fin ?? ''} className="campo" /></label>
        <label><span className="etiqueta">Sede</span><select name="sede_id" defaultValue={e?.sede_id ?? ''} className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
        <label><span className="etiqueta">PIN para marcar asistencia</span><input name="pin" type="password" autoComplete="new-password" inputMode="numeric" pattern="\d{4,8}" placeholder={e?.pin ? 'Ya tiene PIN. Escribe uno nuevo para cambiarlo' : '4 a 8 números'} className="campo" />
          {e?.pin && <span className="mt-1 flex gap-2 text-xs text-suave"><input type="checkbox" name="quitar_pin" />Quitar el PIN</span>}</label>
        <label><span className="etiqueta">Estado</span><select name="activo" defaultValue={e?.activo === false ? 'off' : 'on'} className="campo"><option value="on">Activo</option><option value="off">Retirado</option></select></label>
        <button className="boton boton-primario">Guardar</button>
      </form>
    );
  }

  async function Asistencia() {
    const desde = new Date(Date.now() - 14 * 864e5).toISOString();
    const { data: marcas } = await sb.from('asistencias').select('*, empleado:empleados(nombre)').eq('negocio_id', id).gte('entrada', desde).order('entrada', { ascending: false });
    const lista = marcas ?? [];
    return (<>
      <form action={marcar.bind(null, id)} className="tarjeta flex flex-wrap items-end gap-3 p-5">
        <label><span className="etiqueta">Persona</span><select name="empleado_id" className="campo">{opEmp}</select></label>
        <label><span className="etiqueta">PIN</span><input name="pin" type="password" inputMode="numeric" className="campo w-28" /></label>
        <button className="boton boton-primario">Marcar entrada o salida</button>
      </form>
      <div className="grid gap-4 sm:grid-cols-3">{activos.map((e) => { const m = lista.filter((x) => x.empleado_id === e.id); const dentro = m.some((x) => !x.salida); return (
        <div key={e.id} className="tarjeta p-4"><p className="font-medium">{e.nombre} {dentro && <span className="chip ml-1">Trabajando</span>}</p><p className="text-sm text-suave">{horasAsistencia(m).toFixed(1)} h en los últimos 14 días</p></div>); })}</div>
      <section className="tarjeta p-5"><ul className="space-y-1 text-sm">{lista.slice(0, 40).map((x) => <li key={x.id}>{x.empleado?.nombre} · entrada {new Date(x.entrada).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}{x.salida ? ` · salida ${new Date(x.salida).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })}` : ''}</li>)}</ul></section>
    </>);
  }

  async function Novedades() {
    const { data: novs } = await sb.from('novedades_nomina').select('*, empleado:empleados(nombre)').eq('negocio_id', id).order('desde', { ascending: false }).limit(80);
    return (<>
      <form action={novedad.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-6">
        <label className="sm:col-span-2"><span className="etiqueta">Persona</span><select name="empleado_id" className="campo">{opEmp}</select></label>
        <label className="sm:col-span-2"><span className="etiqueta">Novedad</span><select name="tipo" className="campo">{Object.entries(NOVEDADES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label><span className="etiqueta">Cantidad</span><input name="cantidad" type="number" min={0} step="any" required className="campo" /></label>
        <label><span className="etiqueta">Desde</span><input name="desde" type="date" defaultValue={hoy()} className="campo" /></label>
        <label><span className="etiqueta">Hasta</span><input name="hasta" type="date" className="campo" /></label>
        <label className="sm:col-span-4"><span className="etiqueta">Nota</span><input name="nota" className="campo" placeholder="Incapacidad EPS n.º…" /></label>
        <div className="flex items-end"><button className="boton boton-primario">Registrar</button></div>
      </form>
      <section className="tarjeta p-5"><ul className="space-y-1 text-sm">{(novs ?? []).map((n) => <li key={n.id}><span className="chip mr-2">{NOVEDADES[n.tipo]}</span>{n.empleado?.nombre} · {n.dias ?? n.horas ?? pesos(Number(n.valor))} · {n.desde}{n.hasta ? ` a ${n.hasta}` : ''} <span className="text-suave">{n.nota}</span></li>)}</ul></section>
    </>);
  }

  async function Nomina() {
    const pr = periodo(q.p ?? '');
    const per = `${pr.mes}-${pr.q}`;
    const [{ data: novs }, { data: guardada }] = await Promise.all([
      sb.from('novedades_nomina').select('empleado_id, tipo, desde, dias, horas, valor').eq('negocio_id', id).gte('desde', pr.inicio).lte('desde', pr.fin),
      sb.from('nominas').select('*').eq('negocio_id', id).eq('inicio', pr.inicio).eq('fin', pr.fin).maybeSingle(),
    ]);
    const lineas = guardada?.estado === 'pagada' ? (guardada.detalle as ReturnType<typeof liquidar>[]) : activos.map((e) => liquidar(e as Empleado, (novs ?? []) as Novedad[], pr.dias));
    const tot = (k: keyof ReturnType<typeof liquidar>) => lineas.reduce((s, l) => s + Number(l[k]), 0);
    const cols: [keyof ReturnType<typeof liquidar>, string][] = [['basico', 'Básico'], ['auxilio', 'Aux. transporte'], ['extras', 'Extras y recargos'], ['incapacidad', 'Incapacidad'], ['vacaciones', 'Vacaciones'], ['bonificaciones', 'Bonificaciones'], ['salud', 'Salud 4 %'], ['pension', 'Pensión 4 %'], ['solidaridad', 'Solidaridad'], ['descuentos', 'Descuentos'], ['neto', 'Neto a pagar']];
    return (<>
      <form className="no-print flex flex-wrap gap-2"><input type="hidden" name="v" value="nomina" />
        <select name="p" defaultValue={per} className="campo w-56">{[0, 1, 2].flatMap((k) => { const d = new Date(Date.now() - 5 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); const m = d.toISOString().slice(0, 7); return [['2', `${m} · 2.ª quincena`], ['1', `${m} · 1.ª quincena`], ['m', `${m} · mes completo`]].map(([x, t]) => <option key={`${m}-${x}`} value={`${m}-${x}`}>{t}</option>); })}</select>
        <button className="boton boton-linea">Ver</button><Imprimir texto="Descargar PDF" /></form>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="text-xl">Nómina del {pr.inicio} al {pr.fin} {guardada && <span className="chip ml-2">{guardada.estado}</span>}</h2>
        <table className="mt-3 w-full min-w-[1000px] text-xs"><thead className="text-left text-suave"><tr><th className="py-2">Persona</th><th>Días</th>{cols.map(([, t]) => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{lineas.map((l) => <tr key={l.empleado_id} className="border-t border-borde"><td className="py-2 text-sm">{l.nombre}</td><td>{l.dias}</td>{cols.map(([k]) => <td key={k} className={k === 'neto' ? 'font-semibold' : ''}>{pesos(Number(l[k]))}</td>)}</tr>)}
            <tr className="border-t-2 border-texto font-semibold"><td className="py-2">Total</td><td />{cols.map(([k]) => <td key={k}>{pesos(tot(k))}</td>)}</tr></tbody></table>
        <p className="mt-3 text-xs text-suave">Cálculo de referencia con el salario mínimo y el auxilio de transporte de 2027. No incluye aportes del empleador ni prestaciones sociales; la nómina electrónica ante la DIAN se emite desde tu software contable.</p>
        {guardada?.estado !== 'pagada' && <div className="no-print mt-4 flex gap-2">
          <form action={guardarNomina.bind(null, id, per, false)}><button className="boton boton-linea text-sm">Guardar borrador</button></form>
          <form action={guardarNomina.bind(null, id, per, true)}><button className="boton boton-primario text-sm">Marcar como pagada</button></form></div>}
      </section>
    </>);
  }
}
