import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { DIAS, jornadaSemanal, fechaLocal, horas, minutosProgramados, repartirAprobado, resumenPeriodo, semanasSobreLimite, sumarDias, turnosDe, type Extra, type Jornada } from '@/lib/asistencia';
import { cerrarJornada, configDe, horariosDe, marcar, verificarPin } from '@/lib/marcacion';
import { qr } from '@/lib/qr';
import SinModulo from '@/components/SinModulo';
import Imprimir from '@/components/Imprimir';

const ruta = (id: string) => `/panel/${id}/asistencia`;
const hoy = () => fechaLocal(Date.now());
/** "2026-12-20T08:05" (hora de Bogotá) → instante. */
const deLocal = (v: string) => Date.parse(`${v}:00-05:00`);
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' }) : '—');
const fh = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const ESTADOS: Record<string, string> = { ok: 'Bien', revisar: 'Por revisar', sin_salida: 'Sin salida' };
const quincena = () => { const h = hoy(); const d = Number(h.slice(8)); const fin = new Date(Date.UTC(Number(h.slice(0, 4)), Number(h.slice(5, 7)), 0)).getUTCDate(); return d <= 15 ? [`${h.slice(0, 8)}01`, `${h.slice(0, 8)}15`] : [`${h.slice(0, 8)}16`, `${h.slice(0, 8)}${fin}`]; };
async function quien(sb: SupabaseClient) { return (await sb.auth.getUser()).data.user?.id ?? null; }

// ===== Acciones =====
async function marcarAqui(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const { data: e } = await p.sb.from('empleados').select('id, pin, sede_id').eq('id', String(f.get('empleado_id'))).eq('negocio_id', negocioId).single();
  if (!e) return;
  const err = await verificarPin(p.sb, negocioId, e, String(f.get('pin') || ''), e.sede_id);
  const r = err ? null : await marcar(p.sb, { negocioId, empleadoId: e.id, sedeId: String(f.get('sede_id') || '') || e.sede_id, origen: 'panel' });
  revalidatePath(ruta(negocioId));
  const msg = err ?? (r && !r.ok ? r.motivo : r?.ok ? `${r.tipo === 'entrada' ? 'Entrada' : 'Salida'} registrada a las ${hm(r.hora)}${r.aviso ? `. ${r.aviso}` : ''}` : '');
  redirect(`${ruta(negocioId)}?msg=${encodeURIComponent(msg)}`);
}

async function corregir(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  const motivo = String(f.get('motivo') || '').trim();
  if (!p || !motivo) return;
  const { data: j } = await p.sb.from('asistencias').select('id, empleado_id, entrada').eq('id', String(f.get('id'))).eq('negocio_id', negocioId).single();
  const salida = deLocal(String(f.get('salida') || ''));
  if (!j || !salida || salida <= Date.parse(j.entrada)) return;
  // La marcación original no se borra: se completa la salida y queda quién la corrigió y por qué
  await cerrarJornada(p.sb, negocioId, j, salida, { estado: 'ok', motivo_correccion: motivo, corregida_por: await quien(p.sb) });
  revalidatePath(ruta(negocioId));
}

async function agregarJornada(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  const motivo = String(f.get('motivo') || '').trim();
  const entrada = deLocal(String(f.get('entrada') || '')), salida = deLocal(String(f.get('salida') || ''));
  if (!p || !motivo || !entrada || !salida || salida <= entrada) return;
  const { data: e } = await p.sb.from('empleados').select('id, sede_id').eq('id', String(f.get('empleado_id'))).eq('negocio_id', negocioId).single();
  if (!e) return;
  const { data: j } = await p.sb.from('asistencias').insert({ negocio_id: negocioId, empleado_id: e.id, sede_id: e.sede_id, entrada: new Date(entrada).toISOString(), salida: new Date(salida).toISOString(), origen: 'correccion', estado: 'revisar', motivo_revision: 'Jornada agregada a mano', motivo_correccion: motivo, corregida_por: await quien(p.sb) }).select('id, empleado_id, entrada').single();
  if (j) await cerrarJornada(p.sb, negocioId, j, salida);
  revalidatePath(ruta(negocioId));
}

async function revisada(negocioId: string, asistenciaId: string) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  await p.sb.from('asistencias').update({ estado: 'ok' }).eq('id', asistenciaId).eq('negocio_id', negocioId).eq('estado', 'revisar');
  revalidatePath(ruta(negocioId));
}

async function decidirExtra(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const { data: x } = await p.sb.from('horas_extra').select('*').eq('id', String(f.get('id'))).eq('negocio_id', negocioId).single();
  if (!x || x.en_nomina) return;
  const rechazar = f.get('accion') === 'rechazar';
  const aprobadas = rechazar ? 0 : Math.max(0, Math.min(Number(x.detectadas_min), Math.round(Number(f.get('minutos') ?? x.detectadas_min))));
  const reparto = repartirAprobado({ extra_diurna_min: x.diurna_min, extra_nocturna_min: x.nocturna_min, extra_diurna_dom_min: x.diurna_dom_min, extra_nocturna_dom_min: x.nocturna_dom_min }, aprobadas);
  await p.sb.from('horas_extra').update({ aprobadas_min: aprobadas, aprobado: reparto, estado: rechazar || aprobadas === 0 ? 'rechazada' : aprobadas < Number(x.detectadas_min) ? 'parcial' : 'aprobada',
    decidido_por: await quien(p.sb), decidido_at: new Date().toISOString(), nota: String(f.get('nota') || '') || null }).eq('id', x.id);
  revalidatePath(ruta(negocioId));
}

async function guardarHorario(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const empleadoId = String(f.get('empleado_id'));
  const { data: e } = await p.sb.from('empleados').select('id').eq('id', empleadoId).eq('negocio_id', negocioId).single();
  if (!e) return;
  const filas = [];
  for (let d = 0; d < 7; d++) for (const t of [1, 2]) {
    const a = String(f.get(`i${d}_${t}`) || ''), b = String(f.get(`f${d}_${t}`) || '');
    if (a && b && a !== b) filas.push({ negocio_id: negocioId, empleado_id: e.id, dia_semana: d, inicio: a, fin: b });
  }
  await p.sb.from('horarios').delete().eq('empleado_id', e.id).eq('negocio_id', negocioId);
  if (filas.length) await p.sb.from('horarios').insert(filas);
  revalidatePath(ruta(negocioId));
}

async function copiarHorario(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const de = String(f.get('de')), a = String(f.get('a'));
  if (!de || !a || de === a) return;
  const { data: hs } = await p.sb.from('horarios').select('dia_semana, inicio, fin').eq('empleado_id', de).eq('negocio_id', negocioId);
  await p.sb.from('horarios').delete().eq('empleado_id', a).eq('negocio_id', negocioId);
  if (hs?.length) await p.sb.from('horarios').insert(hs.map((h) => ({ ...h, negocio_id: negocioId, empleado_id: a })));
  revalidatePath(ruta(negocioId));
}

async function excepcion(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const borrar = String(f.get('borrar') || '');
  if (borrar) await p.sb.from('horario_excepciones').delete().eq('id', borrar).eq('negocio_id', negocioId);
  else {
    const fecha = String(f.get('fecha') || ''), descanso = f.get('descanso') === 'on';
    const inicio = descanso ? null : String(f.get('inicio') || '') || null, fin = descanso ? null : String(f.get('fin') || '') || null;
    if (!fecha || (!descanso && (!inicio || !fin))) return;
    const empleadoId = String(f.get('empleado_id'));
    await p.sb.from('horario_excepciones').delete().eq('empleado_id', empleadoId).eq('fecha', fecha).eq('negocio_id', negocioId);
    await p.sb.from('horario_excepciones').insert({ negocio_id: negocioId, empleado_id: empleadoId, fecha, inicio, fin, nota: String(f.get('nota') || '') || null });
  }
  revalidatePath(ruta(negocioId));
}

async function guardarConfig(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const n = (k: string, min: number, max: number, d: number) => Math.min(max, Math.max(min, Number(f.get(k)) || d));
  const fila = { negocio_id: negocioId, tolerancia_min: n('tolerancia_min', 0, 120, 10), minimo_extra_min: n('minimo_extra_min', 1, 240, 15), max_jornada_h: n('max_jornada_h', 8, 24, 16),
    max_precision_m: n('max_precision_m', 20, 1000, 100), exigir_ubicacion: f.get('exigir_ubicacion') === 'on', updated_at: new Date().toISOString() };
  const { data: ya } = await p.sb.from('asistencia_config').select('negocio_id').eq('negocio_id', negocioId).maybeSingle();
  if (ya) await p.sb.from('asistencia_config').update(fila).eq('negocio_id', negocioId); else await p.sb.from('asistencia_config').insert(fila);
  revalidatePath(ruta(negocioId));
}

async function guardarSede(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  const coord = String(f.get('coordenadas') || '').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  const lat = coord ? Number(coord[1]) : null, lng = coord ? Number(coord[2]) : null;
  const valido = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  await p.sb.from('sedes').update({ lat: valido ? lat : null, lng: valido ? lng : null, radio_m: Math.min(2000, Math.max(10, Number(f.get('radio_m')) || 100)) }).eq('id', String(f.get('id'))).eq('negocio_id', negocioId);
  revalidatePath(ruta(negocioId));
}

async function nuevoCodigo(negocioId: string, sedeId: string) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p) return;
  // El QR anterior deja de servir (por ejemplo, si alguien se lo llevó en una foto)
  await p.sb.from('sedes').update({ codigo_marcacion: randomUUID().replace(/-/g, '') }).eq('id', sedeId).eq('negocio_id', negocioId);
  revalidatePath(ruta(negocioId));
}

async function pasarANomina(negocioId: string, desde: string, hasta: string) {
  'use server';
  const p = await conModulo(negocioId, 'asistencia');
  if (!p || !p.modulos.has('personas')) return;
  const [{ data: extras }, { data: jornadas }] = await Promise.all([
    p.sb.from('horas_extra').select('*').eq('negocio_id', negocioId).eq('en_nomina', false).in('estado', ['aprobada', 'parcial']).gte('fecha', desde).lte('fecha', hasta),
    p.sb.from('asistencias').select('id, empleado_id, entrada, recargo_nocturno_min, dominical_min').eq('negocio_id', negocioId).eq('en_nomina', false).not('salida', 'is', null).gte('entrada', new Date(Date.parse(`${desde}T00:00:00-05:00`)).toISOString()).lte('entrada', new Date(Date.parse(`${hasta}T23:59:59-05:00`)).toISOString()),
  ]);
  const novs: Record<string, unknown>[] = [];
  const h = (min: number) => Math.round((min / 60) * 100) / 100;
  const TIPO = { extra_diurna_min: 'hora_extra', extra_nocturna_min: 'hora_extra_nocturna', extra_diurna_dom_min: 'hora_extra_dominical', extra_nocturna_dom_min: 'hora_extra_nocturna_dominical' } as const;
  for (const x of extras ?? []) for (const [k, tipo] of Object.entries(TIPO)) {
    const min = Number((x.aprobado as Record<string, number> | null)?.[k] ?? 0);
    if (min > 0) novs.push({ negocio_id: negocioId, empleado_id: x.empleado_id, tipo, desde: x.fecha, hasta: x.fecha, horas: h(min), nota: 'Horas extra aprobadas (asistencia)' });
  }
  // Recargos del tiempo ordinario: uno por persona y día, porque el recargo dominical cambia con la fecha
  const dia = new Map<string, { empleado_id: string; fecha: string; noc: number; dom: number }>();
  for (const j of jornadas ?? []) {
    const fecha = fechaLocal(Date.parse(j.entrada)), k = `${j.empleado_id}|${fecha}`, a = dia.get(k) ?? { empleado_id: j.empleado_id, fecha, noc: 0, dom: 0 };
    a.noc += Number(j.recargo_nocturno_min ?? 0); a.dom += Number(j.dominical_min ?? 0); dia.set(k, a);
  }
  for (const a of dia.values()) {
    if (a.noc) novs.push({ negocio_id: negocioId, empleado_id: a.empleado_id, tipo: 'recargo_nocturno', desde: a.fecha, hasta: a.fecha, horas: h(a.noc), nota: 'Recargo nocturno (asistencia)' });
    if (a.dom) novs.push({ negocio_id: negocioId, empleado_id: a.empleado_id, tipo: 'recargo_dominical', desde: a.fecha, hasta: a.fecha, horas: h(a.dom), nota: 'Recargo dominical o festivo (asistencia)' });
  }
  if (novs.length) await p.sb.from('novedades_nomina').insert(novs);
  const idsX = (extras ?? []).map((x) => x.id), idsJ = (jornadas ?? []).map((j) => j.id);
  if (idsX.length) await p.sb.from('horas_extra').update({ en_nomina: true }).in('id', idsX);
  if (idsJ.length) await p.sb.from('asistencias').update({ en_nomina: true }).in('id', idsJ);
  revalidatePath(ruta(negocioId));
}

const PEST = [['', 'Hoy'], ['jornadas', 'Jornadas'], ['extras', 'Horas extra'], ['horarios', 'Horarios'], ['reporte', 'Reporte'], ['config', 'Sedes, QR y reglas']] as const;

// Asistencia con QR por sede, horarios, horas extra con aprobación y recargos para la nómina
export default async function Asistencia({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; desde?: string; hasta?: string; e?: string; msg?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'asistencia');
  if (!activo) return <SinModulo negocioId={id} modulo="asistencia" />;
  const v = q.v ?? '';
  const [sedes, { data: emps }, { count: pendientes }] = await Promise.all([
    sedesDe(sb, id),
    sb.from('empleados').select('id, nombre, cargo, sede_id, pin, documento').eq('negocio_id', id).eq('activo', true).order('nombre'),
    sb.from('horas_extra').select('id', { count: 'exact', head: true }).eq('negocio_id', id).eq('estado', 'pendiente'),
  ]);
  const empleados = emps ?? [];
  const nombre = (eid: string) => empleados.find((e) => e.id === eid)?.nombre ?? 'Persona retirada';
  const sedeN = (sid: string | null) => sedes.find((s) => s.id === sid)?.nombre ?? '';
  const opEmp = empleados.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-3xl">Asistencia</h1>
        <nav className="flex flex-wrap gap-1 text-sm">{PEST.map(([k, t]) => <Link key={k} href={k ? `?v=${k}` : '?'} className={`rounded-lg px-3 py-1.5 ${v === k ? 'bg-primario text-white' : 'text-suave'}`}>{t}{k === 'extras' && pendientes ? ` (${pendientes})` : ''}</Link>)}</nav>
      </div>
      {!empleados.length && <p className="tarjeta p-5 text-sm">Primero agrega a tu equipo con su documento y un PIN{modulos.has('personas') ? <> en <Link href={`/panel/${id}/personas`} className="underline">Personas</Link></> : ' más abajo'}.</p>}
      {q.msg && <p className="tarjeta border-primario p-4 text-sm">{q.msg}</p>}
      {v === '' && await Hoy()}
      {v === 'jornadas' && await Jornadas()}
      {v === 'extras' && await Extras()}
      {v === 'horarios' && await Horarios()}
      {v === 'reporte' && await Reporte()}
      {v === 'config' && await Config()}
    </div>
  );

  async function Hoy() {
    const f = hoy(), inicio = new Date(Date.parse(`${sumarDias(f, -1)}T00:00:00-05:00`)).toISOString();
    const [{ data: marcas }, { horarios, excepciones }, { count: revisar }] = await Promise.all([
      sb.from('asistencias').select('*').eq('negocio_id', id).gte('entrada', inicio).order('entrada', { ascending: false }),
      horariosDe(sb, id),
      sb.from('asistencias').select('id', { count: 'exact', head: true }).eq('negocio_id', id).in('estado', ['revisar', 'sin_salida']),
    ]);
    const lista = (marcas ?? []).filter((m) => fechaLocal(Date.parse(m.entrada)) === f || (!m.salida && m.estado !== 'sin_salida'));
    const ahora = Date.now();
    const filas = empleados.map((e) => {
      const turnos = turnosDe(horarios.filter((h) => h.empleado_id === e.id), excepciones.filter((x) => x.empleado_id === e.id), f);
      const m = lista.filter((x) => x.empleado_id === e.id);
      const dentro = m.find((x) => !x.salida && x.estado !== 'sin_salida');
      const estado = dentro ? 'Trabajando' : m.length ? 'Ya salió' : turnos.length && turnos[0][0] < ahora ? 'No ha llegado' : turnos.length ? 'Entra más tarde' : 'Descanso';
      return { e, turnos, m, dentro, estado, tarde: m.some((x) => Number(x.tarde_min) > 0) };
    });
    const cuenta = (s: string) => filas.filter((x) => x.estado === s).length;
    return (<>
      <div className="grid gap-4 sm:grid-cols-5">
        {[['Trabajando', cuenta('Trabajando')], ['Llegaron tarde', filas.filter((x) => x.tarde).length], ['No han llegado', cuenta('No ha llegado')], ['Por revisar', revisar ?? 0], ['Extras por aprobar', pendientes ?? 0]].map(([t, n]) => (
          <div key={t} className="tarjeta p-4"><p className="text-sm text-suave">{t}</p><p className="text-3xl font-bold">{n}</p></div>))}
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="text-xl">Hoy, {new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        <table className="mt-3 w-full min-w-[640px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Persona</th><th>Turno</th><th>Entrada</th><th>Salida</th><th>Estado</th></tr></thead>
          <tbody>{filas.map(({ e, turnos, m, estado, tarde }) => (
            <tr key={e.id} className="border-t border-borde"><td className="py-2 font-medium">{e.nombre}<p className="text-xs font-normal text-suave">{e.cargo}</p></td>
              <td>{turnos.map(([a, b]) => `${hm(new Date(a).toISOString())} a ${hm(new Date(b).toISOString())}`).join(' y ') || 'Descanso'}</td>
              <td>{m.map((x) => hm(x.entrada)).reverse().join(', ') || '—'}{tarde && <span className="chip ml-1">Tarde</span>}</td>
              <td>{m.map((x) => hm(x.salida)).reverse().join(', ') || '—'}</td>
              <td><span className={`chip ${estado === 'No ha llegado' ? 'bg-red-50 text-red-700' : ''}`}>{estado}</span>{m.some((x) => x.estado !== 'ok') && <span className="chip ml-1">Revisar</span>}</td></tr>))}</tbody></table>
      </section>
      <form action={marcarAqui.bind(null, id)} className="tarjeta flex flex-wrap items-end gap-3 p-5">
        <div className="w-full"><h2 className="text-xl">Marcar desde este equipo</h2><p className="text-sm text-suave">Para una tableta en la entrada del negocio. Desde el celular, cada persona escanea el QR de su sede (en Sedes, QR y reglas).</p></div>
        <label><span className="etiqueta">Persona</span><select name="empleado_id" className="campo">{opEmp}</select></label>
        {sedes.length > 1 && <label><span className="etiqueta">Sede</span><select name="sede_id" className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>}
        <label className="grid"><span className="etiqueta">PIN</span><input name="pin" type="password" inputMode="numeric" required className="campo w-28" /></label>
        <button className="boton boton-primario">Marcar entrada o salida</button>
      </form>
    </>);
  }

  async function Jornadas() {
    const [d0, d1] = [q.desde ?? sumarDias(hoy(), -14), q.hasta ?? hoy()];
    let c = sb.from('asistencias').select('*').eq('negocio_id', id).gte('entrada', new Date(Date.parse(`${d0}T00:00:00-05:00`)).toISOString()).lte('entrada', new Date(Date.parse(`${d1}T23:59:59-05:00`)).toISOString()).order('entrada', { ascending: false }).limit(300);
    if (q.e) c = c.eq('empleado_id', q.e);
    const [{ data: js }, { data: intentos }] = await Promise.all([c, sb.from('intentos_marcacion').select('*').eq('negocio_id', id).order('created_at', { ascending: false }).limit(30)]);
    const lista = js ?? [];
    const pend = lista.filter((j) => j.estado !== 'ok' || !j.salida);
    return (<>
      <form className="no-print flex flex-wrap items-end gap-2"><input type="hidden" name="v" value="jornadas" />
        <label><span className="etiqueta">Desde</span><input type="date" name="desde" defaultValue={d0} className="campo" /></label>
        <label><span className="etiqueta">Hasta</span><input type="date" name="hasta" defaultValue={d1} className="campo" /></label>
        <label><span className="etiqueta">Persona</span><select name="e" defaultValue={q.e ?? ''} className="campo"><option value="">Todas</option>{opEmp}</select></label>
        <button className="boton boton-linea">Ver</button></form>
      {pend.length > 0 && <section className="tarjeta space-y-3 p-5">
        <h2 className="text-xl">Por revisar ({pend.length})</h2>
        {pend.map((j) => (
          <div key={j.id} className="flex flex-wrap items-end gap-3 border-t border-borde pt-3 text-sm">
            <div className="mr-auto"><p className="font-medium">{nombre(j.empleado_id)} · entrada {fh(j.entrada)}{j.salida ? ` · salida ${hm(j.salida)}` : ''}</p><p className="text-suave">{ESTADOS[j.estado]}{j.motivo_revision ? `: ${j.motivo_revision}` : !j.salida ? ': jornada abierta' : ''}</p></div>
            <form action={corregir.bind(null, id)} className="flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={j.id} />
              <label><span className="etiqueta">{j.salida ? 'Corregir salida' : 'Registrar salida'}</span><input type="datetime-local" name="salida" required defaultValue={j.salida ? new Date(Date.parse(j.salida) - 5 * 3600e3).toISOString().slice(0, 16) : ''} className="campo" /></label>
              <label><span className="etiqueta">Motivo</span><input name="motivo" required placeholder="Olvidó marcar la salida" className="campo w-56" /></label>
              <button className="boton boton-linea">Guardar</button></form>
            {j.estado === 'revisar' && j.salida && <form action={revisada.bind(null, id, j.id)}><button className="text-sm underline">Está bien</button></form>}
          </div>))}
      </section>}
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[860px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Persona</th><th>Entrada</th><th>Salida</th><th>Sede</th><th>Trabajado</th><th>Programado</th><th>Tarde</th><th>Ubicación</th><th>Estado</th></tr></thead>
          <tbody>{lista.map((j) => (
            <tr key={j.id} className="border-t border-borde"><td className="py-2">{nombre(j.empleado_id)}</td><td>{fh(j.entrada)}</td><td>{hm(j.salida)}</td><td>{sedeN(j.sede_id)}{j.sede_salida_id && j.sede_salida_id !== j.sede_id ? ` → ${sedeN(j.sede_salida_id)}` : ''}</td>
              <td>{j.trabajado_min != null ? horas(j.trabajado_min) : '—'}</td><td>{j.programado_min ? horas(j.programado_min) : '—'}</td><td>{Number(j.tarde_min) > 0 ? `${j.tarde_min} min` : ''}</td>
              <td className="text-xs">{j.distancia_entrada_m != null ? `${j.distancia_entrada_m} m` : j.origen === 'panel' ? 'En el negocio' : j.origen === 'correccion' ? 'Corrección' : '—'}</td>
              <td><span className="chip">{ESTADOS[j.estado] ?? j.estado}</span>{j.motivo_correccion && <p className="text-xs text-suave">Corregida: {j.motivo_correccion}</p>}</td></tr>))}</tbody></table>
      </section>
      <details className="tarjeta p-5"><summary className="cursor-pointer text-xl">Agregar jornada olvidada</summary>
        <form action={agregarJornada.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-5">
          <label><span className="etiqueta">Persona</span><select name="empleado_id" className="campo">{opEmp}</select></label>
          <label><span className="etiqueta">Entrada</span><input type="datetime-local" name="entrada" required className="campo" /></label>
          <label><span className="etiqueta">Salida</span><input type="datetime-local" name="salida" required className="campo" /></label>
          <label><span className="etiqueta">Motivo</span><input name="motivo" required className="campo" placeholder="El celular no tenía datos" /></label>
          <div className="flex items-end"><button className="boton boton-primario">Agregar</button></div>
        </form></details>
      <details className="tarjeta p-5"><summary className="cursor-pointer text-xl">Intentos rechazados ({intentos?.length ?? 0})</summary>
        <ul className="mt-3 space-y-1 text-sm">{(intentos ?? []).map((x) => <li key={x.id}>{fh(x.created_at)} · {x.empleado_id ? nombre(x.empleado_id) : 'Desconocido'} · {x.detalle ?? x.motivo}{x.sede_id ? ` · ${sedeN(x.sede_id)}` : ''}</li>)}</ul></details>
    </>);
  }

  async function Extras() {
    const { data: xs } = await sb.from('horas_extra').select('*').eq('negocio_id', id).order('fecha', { ascending: false }).limit(120);
    const lista = xs ?? [];
    const pend = lista.filter((x) => x.estado === 'pendiente'), hechas = lista.filter((x) => x.estado !== 'pendiente');
    const det = (x: (typeof lista)[number]) => [['diurna', x.diurna_min], ['nocturna', x.nocturna_min], ['dominical diurna', x.diurna_dom_min], ['dominical nocturna', x.nocturna_dom_min]].filter(([, m]) => Number(m) > 0).map(([t, m]) => `${horas(Number(m))} ${t}`).join(' · ');
    return (<>
      <p className="max-w-3xl text-sm text-suave">Se detectan al cerrar cada jornada: tiempo trabajado por encima del horario programado. Aprueba todo, una parte o recházalas. Rechazar no borra el tiempo trabajado; solo define cuánto se paga como extra.</p>
      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-xl">Por aprobar ({pend.length})</h2>
        {!pend.length && <p className="text-sm text-suave">No hay horas extra pendientes.</p>}
        {pend.map((x) => (
          <form key={x.id} action={decidirExtra.bind(null, id)} className="flex flex-wrap items-end gap-3 border-t border-borde pt-3 text-sm"><input type="hidden" name="id" value={x.id} />
            <div className="mr-auto"><p className="font-medium">{nombre(x.empleado_id)} · {x.fecha} · {horas(x.detectadas_min)}</p><p className="text-suave">{det(x)}</p>{x.nota && <p className="text-xs text-suave">{x.nota}</p>}</div>
            <label><span className="etiqueta">Minutos a pagar</span><input name="minutos" type="number" min={0} max={x.detectadas_min} defaultValue={x.detectadas_min} className="campo w-28" /></label>
            <label><span className="etiqueta">Nota</span><input name="nota" className="campo w-48" placeholder="Inventario de fin de mes" /></label>
            <button name="accion" value="aprobar" className="boton boton-primario">Aprobar</button>
            <button name="accion" value="rechazar" className="boton boton-linea">Rechazar</button>
          </form>))}
      </section>
      <section className="tarjeta overflow-x-auto p-5"><h2 className="text-xl">Decididas</h2>
        <table className="mt-3 w-full min-w-[640px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Persona</th><th>Fecha</th><th>Detectadas</th><th>Aprobadas</th><th>Estado</th><th>Nómina</th></tr></thead>
          <tbody>{hechas.map((x) => <tr key={x.id} className="border-t border-borde"><td className="py-2">{nombre(x.empleado_id)}</td><td>{x.fecha}</td><td>{horas(x.detectadas_min)}</td><td>{horas(Number(x.aprobadas_min ?? 0))}</td><td><span className="chip">{x.estado}</span></td><td>{x.en_nomina ? 'Pasada' : '—'}</td></tr>)}</tbody></table>
      </section>
    </>);
  }

  async function Horarios() {
    const { horarios, excepciones } = await horariosDe(sb, id);
    const orden = [1, 2, 3, 4, 5, 6, 0];
    return (<>
      <p className="max-w-3xl text-sm text-suave">Hasta dos turnos por día (turno partido). Si la hora de fin es menor que la de inicio, el turno termina al día siguiente (por ejemplo, 22:00 a 06:00). Un día sin turno es descanso. Jornada máxima legal hoy: {jornadaSemanal(hoy())} horas a la semana.</p>
      {empleados.map((e) => {
        const hs = horarios.filter((h) => h.empleado_id === e.id);
        const total = [0, 1, 2, 3, 4, 5, 6].reduce((s, d) => s + minutosProgramados(hs, [], sumarDias('2027-01-03', d)), 0);
        return (
          <details key={e.id} className="tarjeta p-5" open={!hs.length && empleados.length <= 3}>
            <summary className="cursor-pointer"><span className="text-lg font-semibold">{e.nombre}</span> <span className="text-sm text-suave">{hs.length ? `${horas(total)} a la semana` : 'Sin horario'}</span>{total > jornadaSemanal(hoy()) * 60 && <span className="chip ml-2 bg-red-50 text-red-700">Pasa de {jornadaSemanal(hoy())} h</span>}</summary>
            <form action={guardarHorario.bind(null, id)} className="mt-3 space-y-2"><input type="hidden" name="empleado_id" value={e.id} />
              <div className="grid gap-2 sm:grid-cols-7">{orden.map((d) => { const dd = hs.filter((h) => Number(h.dia_semana) === d); return (
                <div key={d} className="rounded-lg border border-borde p-2 text-xs"><p className="font-medium">{DIAS[d]}</p>
                  {[1, 2].map((t) => <div key={t} className="mt-1 grid grid-cols-2 gap-1"><input type="time" name={`i${d}_${t}`} defaultValue={dd[t - 1]?.inicio ?? ''} className="campo px-1 py-1 text-xs" /><input type="time" name={`f${d}_${t}`} defaultValue={dd[t - 1]?.fin ?? ''} className="campo px-1 py-1 text-xs" /></div>)}</div>); })}</div>
              <button className="boton boton-primario text-sm">Guardar horario</button>
            </form>
          </details>);
      })}
      {empleados.length > 1 && <form action={copiarHorario.bind(null, id)} className="tarjeta flex flex-wrap items-end gap-2 p-5">
        <label><span className="etiqueta">Copiar el horario de</span><select name="de" className="campo">{opEmp}</select></label>
        <label><span className="etiqueta">a</span><select name="a" className="campo">{opEmp}</select></label><button className="boton boton-linea">Copiar</button></form>}
      <section className="tarjeta p-5">
        <h2 className="text-xl">Cambio puntual de un día</h2>
        <form action={excepcion.bind(null, id)} className="mt-3 grid gap-2 sm:grid-cols-6">
          <label className="sm:col-span-2"><span className="etiqueta">Persona</span><select name="empleado_id" className="campo">{opEmp}</select></label>
          <label><span className="etiqueta">Fecha</span><input type="date" name="fecha" required className="campo" /></label>
          <label><span className="etiqueta">Inicio</span><input type="time" name="inicio" className="campo" /></label>
          <label><span className="etiqueta">Fin</span><input type="time" name="fin" className="campo" /></label>
          <label className="flex items-end gap-2 text-sm"><input type="checkbox" name="descanso" /> Descanso ese día</label>
          <label className="sm:col-span-5"><span className="etiqueta">Nota</span><input name="nota" className="campo" placeholder="Cubre el turno de Julián" /></label>
          <div className="flex items-end"><button className="boton boton-primario">Guardar</button></div>
        </form>
        <ul className="mt-4 space-y-1 text-sm">{excepciones.filter((x) => x.fecha >= sumarDias(hoy(), -7)).sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => (
          <li key={`${x.empleado_id}${x.fecha}`} className="flex items-center gap-2">{x.fecha} · {nombre(x.empleado_id!)} · {x.inicio ? `${x.inicio} a ${x.fin}` : 'Descanso'}
            <form action={excepcion.bind(null, id)}><input type="hidden" name="borrar" value={x.id ?? ''} /><button className="text-xs text-suave underline">Quitar</button></form></li>))}</ul>
      </section>
    </>);
  }

  async function Reporte() {
    const [qa, qb] = quincena();
    const d0 = q.desde ?? qa, d1 = q.hasta ?? qb;
    const [{ data: js }, { data: xs }, { horarios, excepciones }] = await Promise.all([
      sb.from('asistencias').select('empleado_id, entrada, salida, estado, trabajado_min, tarde_min, recargo_nocturno_min, dominical_min, en_nomina').eq('negocio_id', id).gte('entrada', new Date(Date.parse(`${d0}T00:00:00-05:00`)).toISOString()).lte('entrada', new Date(Date.parse(`${d1}T23:59:59-05:00`)).toISOString()),
      sb.from('horas_extra').select('empleado_id, detectadas_min, aprobadas_min, estado, en_nomina').eq('negocio_id', id).gte('fecha', d0).lte('fecha', d1),
      horariosDe(sb, id),
    ]);
    const filas = empleados.map((e) => ({ e, r: resumenPeriodo(e, (js ?? []) as Jornada[], (xs ?? []) as Extra[], horarios, excepciones, d0, d1), sobre: semanasSobreLimite((js ?? []) as Jornada[], e.id) }));
    const porPasar = (xs ?? []).some((x) => !x.en_nomina && ['aprobada', 'parcial'].includes(x.estado)) || (js ?? []).some((j) => !j.en_nomina && j.salida && (Number(j.recargo_nocturno_min) || Number(j.dominical_min)));
    const n1 = (x: number) => x.toLocaleString('es-CO', { maximumFractionDigits: 1 });
    return (<>
      <form className="no-print flex flex-wrap items-end gap-2"><input type="hidden" name="v" value="reporte" />
        <label><span className="etiqueta">Desde</span><input type="date" name="desde" defaultValue={d0} className="campo" /></label>
        <label><span className="etiqueta">Hasta</span><input type="date" name="hasta" defaultValue={d1} className="campo" /></label>
        <button className="boton boton-linea">Ver</button>
        <a href={`/panel/${id}/asistencia/csv?desde=${d0}&hasta=${d1}`} className="boton boton-linea">Descargar Excel (CSV)</a><Imprimir texto="Descargar PDF" /></form>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="text-xl">Del {d0} al {d1}</h2>
        <table className="mt-3 w-full min-w-[900px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Persona</th><th>Programadas</th><th>Trabajadas</th><th>Extra detectada</th><th>Extra aprobada</th><th>Pendiente</th><th>Recargo nocturno</th><th>Dominical/festivo</th><th>Tardes</th><th>Ausencias</th><th>Por revisar</th></tr></thead>
          <tbody>{filas.map(({ e, r, sobre }) => (
            <tr key={e.id} className="border-t border-borde align-top"><td className="whitespace-nowrap py-2 font-medium">{e.nombre}{sobre.map((s) => <p key={s.lunes} className="text-xs font-normal text-red-700">Semana del {s.lunes}: {n1(s.horas)} h (máximo {s.limite})</p>)}</td>
              <td>{n1(r.programado_h)} h</td><td>{n1(r.trabajado_h)} h</td><td>{n1(r.extra_detectada_h)} h</td><td>{n1(r.extra_aprobada_h)} h</td><td>{r.extra_pendiente_h ? `${n1(r.extra_pendiente_h)} h` : ''}</td>
              <td>{n1(r.recargo_nocturno_h)} h</td><td>{n1(r.dominical_h)} h</td><td>{r.tardes || ''}</td><td>{r.ausencias || ''}</td><td>{r.por_revisar || ''}</td></tr>))}</tbody></table>
        <p className="mt-3 text-xs text-suave">Recargos con la Ley 2466 de 2025: jornada nocturna desde las 7 p. m., recargo nocturno 35 %, extra diurna 25 %, extra nocturna 75 % y dominical o festivo 90 % hasta el 30 de junio de 2027 (100 % desde el 1 de julio de 2027). Las ausencias son días con turno y sin marcación; revisa vacaciones e incapacidades en Personas.</p>
        {modulos.has('personas') ? (porPasar
          ? <form action={pasarANomina.bind(null, id, d0, d1)} className="no-print mt-4"><button className="boton boton-primario">Pasar extras aprobadas y recargos a la nómina</button><p className="mt-1 text-xs text-suave">Crea las novedades en Personas para que la nómina del periodo las pague. Cada hora se pasa una sola vez.</p></form>
          : <p className="mt-4 text-sm text-suave">Todo lo aprobado de este periodo ya está en la nómina.</p>)
          : <p className="mt-4 text-sm text-suave">Con el módulo Personas, las extras aprobadas y los recargos pasan solos a la nómina.</p>}
      </section>
    </>);
  }

  async function Config() {
    const cfg = await configDe(sb, id);
    const { data: ss } = await sb.from('sedes').select('id, nombre, lat, lng, radio_m, codigo_marcacion').eq('negocio_id', id).eq('activa', true).order('principal', { ascending: false });
    const base = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
    const conQr = await Promise.all((ss ?? []).map(async (s) => ({ ...s, url: `${base}/marcar/${s.codigo_marcacion}`, img: await qr(`${base}/marcar/${s.codigo_marcacion}`) })));
    const sinPin = empleados.filter((e) => !e.pin || !e.documento);
    return (<>
      {sinPin.length > 0 && <p className="tarjeta p-4 text-sm">Para marcar con el QR cada persona necesita documento y PIN. Faltan: {sinPin.map((e) => e.nombre).join(', ')}{modulos.has('personas') ? <> (agrégalos en <Link href={`/panel/${id}/personas`} className="underline">Personas</Link>)</> : ''}.</p>}
      <div className="grid gap-4 md:grid-cols-2">{conQr.map((s) => (
        <div key={s.id} className="tarjeta grid gap-3 p-5 sm:grid-cols-[1fr_auto]">
          <form action={guardarSede.bind(null, id)} className="grid content-start gap-2"><input type="hidden" name="id" value={s.id} />
            <h2 className="text-xl">{s.nombre}</h2>
            <label><span className="etiqueta">Ubicación de la sede (latitud, longitud)</span><input name="coordenadas" defaultValue={s.lat != null ? `${s.lat}, ${s.lng}` : ''} placeholder="4.1420, -73.6266" className="campo" /></label>
            <p className="text-xs text-suave">En Google Maps, mantén presionado el punto de la sede y copia los números que aparecen.</p>
            <label><span className="etiqueta">Radio permitido (metros)</span><input name="radio_m" type="number" min={10} max={2000} defaultValue={s.radio_m ?? 100} className="campo" /></label>
            <button className="boton boton-linea text-sm">Guardar</button>
            {s.lat == null && <p className="text-xs text-red-700">Sin ubicación, el QR funciona pero no se comprueba que la persona esté en la sede.</p>}
          </form>
          <div className="text-center"><img src={s.img} alt={`QR de asistencia de ${s.nombre}`} className="mx-auto w-40 rounded-lg" /><p className="mt-1 text-xs text-suave">Imprime y pega en la entrada</p>
            <a href={s.url} target="_blank" className="text-xs underline">Abrir</a>
            <form action={nuevoCodigo.bind(null, id, s.id)} className="no-print"><button className="mt-1 text-xs text-suave underline">Cambiar QR (el anterior deja de servir)</button></form></div>
        </div>))}</div>
      <form action={guardarConfig.bind(null, id)} className="tarjeta grid gap-3 p-5 sm:grid-cols-3">
        <h2 className="text-xl sm:col-span-3">Reglas</h2>
        <label><span className="etiqueta">Llegada tarde después de (min)</span><input name="tolerancia_min" type="number" defaultValue={cfg.tolerancia_min} className="campo" /></label>
        <label><span className="etiqueta">Extra mínima para aprobar (min)</span><input name="minimo_extra_min" type="number" defaultValue={cfg.minimo_extra_min} className="campo" /></label>
        <label><span className="etiqueta">Salida olvidada después de (horas)</span><input name="max_jornada_h" type="number" defaultValue={cfg.max_jornada_h} className="campo" /></label>
        <label><span className="etiqueta">Precisión máxima del GPS (m)</span><input name="max_precision_m" type="number" defaultValue={cfg.max_precision_m} className="campo" /></label>
        <label className="flex items-end gap-2 text-sm sm:col-span-2"><input type="checkbox" name="exigir_ubicacion" defaultChecked={cfg.exigir_ubicacion} /> Exigir ubicación al marcar con el QR (sin ella, la marcación se rechaza)</label>
        <button className="boton boton-primario sm:col-span-3 sm:w-fit">Guardar reglas</button>
      </form>
      <section className="tarjeta p-5 text-sm text-suave"><h2 className="text-xl text-texto">Cómo protege la marcación</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5"><li>La hora la pone el servidor, nunca el celular.</li><li>Cada persona marca con su documento y su PIN; después de 5 PIN errados se bloquea 15 minutos.</li><li>La ubicación se pide una sola vez al marcar y se compara con el radio de la sede. Al borde del área, la marcación queda por revisar.</li><li>Si marca desde un celular distinto al de siempre, o sale en otra sede, queda por revisar.</li><li>No se permiten dos entradas abiertas ni dos marcaciones en menos de un minuto.</li><li>Una jornada sin salida por más de {cfg.max_jornada_h} horas queda sin salida (nunca se inventa la hora); la corriges con un motivo.</li></ul>
        <p className="mt-2">Un QR fijo se puede fotografiar y el GPS de un celular se puede falsear con aplicaciones: por eso se piden PIN y ubicación, y se registran los intentos rechazados. Si alguien se lleva el QR, cámbialo aquí.</p></section>
    </>);
  }
}
