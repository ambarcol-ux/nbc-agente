// Asistencia y horas extra: turnos programados, análisis de cada jornada y validación de la ubicación al marcar.
// Todo es puro (sin base de datos) para poder probarlo solo. Hora de Colombia (UTC-5, sin horario de verano).
import { esDominicalOFestivo } from './festivos.ts';

export const ZONA_MS = 5 * 3600e3;
const MIN = 60e3;

/** Fecha local AAAA-MM-DD de un instante. */
export const fechaLocal = (ms: number) => new Date(ms - ZONA_MS).toISOString().slice(0, 10);
/** Minuto del día local (0 a 1439). */
export const minutoLocal = (ms: number) => { const d = new Date(ms - ZONA_MS); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** 0 = domingo … 6 = sábado. */
export const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
/** Instante de la medianoche local de una fecha. */
export const medianoche = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`) + ZONA_MS;
export const sumarDias = (fecha: string, n: number) => new Date(Date.parse(`${fecha}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const aMinutos = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// ===== Parámetros legales con fecha de vigencia (Código Sustantivo del Trabajo, Ley 2101 de 2021 y Ley 2466 de 2025) =====
/** Inicio de la jornada nocturna en minutos: 9 p. m. hasta el 24/12/2025 y 7 p. m. desde el 25/12/2025 (Ley 2466). Termina a las 6 a. m. */
export const inicioNocturna = (fecha: string) => (fecha >= '2025-12-25' ? 19 * 60 : 21 * 60);
export const FIN_NOCTURNA = 6 * 60;
/** Recargo dominical y festivo: 75 %, 80 % desde 1/7/2025, 90 % desde 1/7/2026 y 100 % desde 1/7/2027 (Ley 2466). */
export const recargoDominical = (fecha: string) => (fecha < '2025-07-01' ? 0.75 : fecha < '2026-07-01' ? 0.8 : fecha < '2027-07-01' ? 0.9 : 1);
export const RECARGO_NOCTURNO = 0.35, EXTRA_DIURNA = 0.25, EXTRA_NOCTURNA = 0.75;
/** Jornada máxima semanal (Ley 2101): baja una o dos horas cada 15 de julio hasta 42 h en 2026. */
export const jornadaSemanal = (fecha: string) => (fecha < '2023-07-15' ? 48 : fecha < '2024-07-15' ? 47 : fecha < '2025-07-15' ? 46 : fecha < '2026-07-15' ? 44 : 42);
/** Factor sobre el valor de la hora ordinaria para cada concepto (lo usa la nómina). */
export function factorHora(tipo: string, fecha: string) {
  const dom = recargoDominical(fecha);
  switch (tipo) {
    case 'hora_extra': return 1 + EXTRA_DIURNA;
    case 'hora_extra_nocturna': return 1 + EXTRA_NOCTURNA;
    case 'hora_extra_dominical': return 1 + EXTRA_DIURNA + dom;
    case 'hora_extra_nocturna_dominical': return 1 + EXTRA_NOCTURNA + dom;
    case 'recargo_nocturno': return RECARGO_NOCTURNO;
    case 'recargo_dominical': return dom;
    default: return 0;
  }
}

// ===== Turnos =====
export type Horario = { empleado_id?: string; dia_semana: number; inicio: string; fin: string };
/** Cambio puntual de un día: reemplaza los turnos de esa fecha. Sin inicio = descanso. */
export type Excepcion = { id?: string; empleado_id?: string; fecha: string; inicio: string | null; fin: string | null };
export type Intervalo = [number, number];

/** Turnos programados de una fecha (instantes). Si el fin es antes del inicio, termina al día siguiente. */
export function turnosDe(horarios: Horario[], excepciones: Excepcion[], fecha: string): Intervalo[] {
  const exc = excepciones.filter((e) => e.fecha === fecha);
  const filas = exc.length ? exc.filter((e) => e.inicio && e.fin).map((e) => ({ inicio: e.inicio!, fin: e.fin! })) : horarios.filter((h) => Number(h.dia_semana) === diaSemana(fecha));
  const base = medianoche(fecha);
  return filas.map((h) => {
    const a = aMinutos(h.inicio), b = aMinutos(h.fin);
    return [base + a * MIN, base + (b <= a ? b + 1440 : b) * MIN] as Intervalo;
  }).sort((x, y) => x[0] - y[0]);
}

/** Minutos programados de una fecha. */
export const minutosProgramados = (horarios: Horario[], excepciones: Excepcion[], fecha: string) =>
  turnosDe(horarios, excepciones, fecha).reduce((s, [a, b]) => s + (b - a) / MIN, 0);

/** Minutos de llegada tarde respecto al turno que empieza más cerca de la entrada (0 si llegó dentro de la tolerancia). */
export function tardanza(entrada: number, horarios: Horario[], excepciones: Excepcion[], tolerancia = 10) {
  const f = fechaLocal(entrada);
  const turnos = [...turnosDe(horarios, excepciones, sumarDias(f, -1)), ...turnosDe(horarios, excepciones, f)].filter(([, b]) => b > entrada);
  if (!turnos.length) return 0;
  const t = turnos.reduce((m, x) => (Math.abs(x[0] - entrada) < Math.abs(m[0] - entrada) ? x : m));
  const tarde = Math.round((entrada - t[0]) / MIN);
  return tarde > tolerancia ? tarde : 0;
}

export type Analisis = {
  trabajado_min: number; programado_min: number; tarde_min: number;
  extra_diurna_min: number; extra_nocturna_min: number; extra_diurna_dom_min: number; extra_nocturna_dom_min: number; extra_total_min: number;
  recargo_nocturno_min: number; dominical_min: number;
};

/**
 * Analiza una jornada cerrada. Las horas extra son el tiempo trabajado por encima del programado (desde `minimoExtra`),
 * tomado del final de la jornada y clasificado en diurno o nocturno y ordinario o dominical/festivo.
 * Sin horario configurado no se detectan extras (no hay con qué comparar). Un día de descanso trabajado es todo extra.
 */
export function analizarJornada(entrada: number, salida: number, horarios: Horario[], excepciones: Excepcion[] = [], op: { minimoExtra?: number; tolerancia?: number } = {}): Analisis {
  const minimo = op.minimoExtra ?? 15;
  const f = fechaLocal(entrada);
  const candidatos = [-1, 0, 1].flatMap((d) => turnosDe(horarios, excepciones, sumarDias(f, d)));
  const turnos = candidatos.filter(([a, b]) => a < salida && b > entrada);
  const trabajado = Math.max(0, Math.round((salida - entrada) / MIN));
  const programado = turnos.reduce((s, [a, b]) => s + Math.round((b - a) / MIN), 0);
  const conHorario = horarios.length > 0 || excepciones.length > 0;
  const tarde = turnos.length ? Math.max(0, Math.round((entrada - turnos[0][0]) / MIN)) : 0;

  type Minuto = { nocturno: boolean; dominical: boolean };
  const clase = (t: number): Minuto => { const fe = fechaLocal(t), m = minutoLocal(t); return { nocturno: m >= inicioNocturna(fe) || m < FIN_NOCTURNA, dominical: esDominicalOFestivo(fe) }; };
  const fuera: Minuto[] = [];
  let recNoc = 0, dom = 0;
  for (let k = 0; k < trabajado; k++) {
    const t = entrada + k * MIN;
    const c = clase(t);
    if (turnos.some(([a, b]) => t >= a && t < b)) { if (c.nocturno) recNoc++; if (c.dominical) dom++; }
    else fuera.push(c);
  }
  let extra = conHorario ? Math.max(0, trabajado - programado) : 0;
  if (extra < minimo) extra = 0;
  extra = Math.min(extra, fuera.length);
  const ordinarios = fuera.slice(0, fuera.length - extra), extras = fuera.slice(fuera.length - extra);
  // El tiempo fuera del turno que no es extra (compensa una llegada tarde) se paga como ordinario, con sus recargos
  for (const c of ordinarios) { if (c.nocturno) recNoc++; if (c.dominical) dom++; }
  const cuenta = (n: boolean, d: boolean) => extras.filter((c) => c.nocturno === n && c.dominical === d).length;
  return {
    trabajado_min: trabajado, programado_min: programado, tarde_min: op.tolerancia != null && tarde <= op.tolerancia ? 0 : tarde,
    extra_diurna_min: cuenta(false, false), extra_nocturna_min: cuenta(true, false), extra_diurna_dom_min: cuenta(false, true), extra_nocturna_dom_min: cuenta(true, true), extra_total_min: extras.length,
    recargo_nocturno_min: recNoc, dominical_min: dom,
  };
}

/** Reparte los minutos aprobados (todo o parte) en proporción a la clasificación detectada. */
export function repartirAprobado(det: Pick<Analisis, 'extra_diurna_min' | 'extra_nocturna_min' | 'extra_diurna_dom_min' | 'extra_nocturna_dom_min'>, aprobados: number) {
  const claves = ['extra_diurna_min', 'extra_nocturna_min', 'extra_diurna_dom_min', 'extra_nocturna_dom_min'] as const;
  const total = claves.reduce((s, k) => s + Number(det[k]), 0);
  const a = Math.max(0, Math.min(aprobados, total));
  if (!total) return { extra_diurna_min: 0, extra_nocturna_min: 0, extra_diurna_dom_min: 0, extra_nocturna_dom_min: 0 };
  const out = Object.fromEntries(claves.map((k) => [k, Math.floor((Number(det[k]) * a) / total)])) as Record<(typeof claves)[number], number>;
  let resto = a - claves.reduce((s, k) => s + out[k], 0);
  for (const k of claves) if (resto > 0 && out[k] < Number(det[k])) { out[k]++; resto--; }
  return out;
}

// ===== Ubicación =====
/** Distancia en metros entre dos puntos (Haversine). */
export function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export type Ubicacion = { lat: number; lng: number; precision: number };
export type ResultadoUbicacion = { estado: 'ok' | 'revisar' | 'rechazo'; distancia: number | null; motivo?: string };

/**
 * Dentro del radio: aceptada. Dentro del radio más la precisión del GPS: aceptada para revisar.
 * Precisión peor que el máximo, sin ubicación (si se exige) o más lejos: rechazada.
 */
export function evaluarUbicacion(sede: { lat: number | null; lng: number | null; radio_m: number | null }, pos: Ubicacion | null, op: { exigir: boolean; maxPrecision?: number }): ResultadoUbicacion {
  if (sede.lat == null || sede.lng == null) return { estado: 'ok', distancia: null };
  if (!pos) return op.exigir ? { estado: 'rechazo', distancia: null, motivo: 'Activa la ubicación del celular para marcar' } : { estado: 'revisar', distancia: null, motivo: 'Marcó sin ubicación' };
  const max = op.maxPrecision ?? 100;
  if (pos.precision > max) return { estado: 'rechazo', distancia: null, motivo: `El GPS no es preciso (±${Math.round(pos.precision)} m). Sal a un lugar abierto e intenta de nuevo` };
  const d = distanciaM(pos.lat, pos.lng, Number(sede.lat), Number(sede.lng)), radio = Number(sede.radio_m ?? 100);
  if (d <= radio) return { estado: 'ok', distancia: d };
  if (d <= radio + pos.precision) return { estado: 'revisar', distancia: d, motivo: `Al borde del área de la sede (${d} m)` };
  return { estado: 'rechazo', distancia: d, motivo: `Estás a ${d} m de la sede; debes estar a menos de ${radio} m` };
}

// ===== Reporte =====
export type Jornada = { empleado_id: string; entrada: string; salida: string | null; estado?: string | null; trabajado_min?: number | null; tarde_min?: number | null; recargo_nocturno_min?: number | null; dominical_min?: number | null };
export type Extra = { empleado_id: string; detectadas_min: number; aprobadas_min: number | null; estado: string };

/** Resumen por empleado de un periodo (fechas locales, ambos extremos incluidos). */
export function resumenPeriodo(emp: { id: string }, jornadas: Jornada[], extras: Extra[], horarios: Horario[], excepciones: Excepcion[], desde: string, hasta: string, hoy = fechaLocal(Date.now())) {
  const mias = jornadas.filter((j) => j.empleado_id === emp.id);
  const hs = horarios.filter((h) => !h.empleado_id || h.empleado_id === emp.id), ex = excepciones.filter((e) => !e.empleado_id || e.empleado_id === emp.id);
  let programado = 0, ausencias = 0;
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const p = minutosProgramados(hs, ex, f);
    programado += p;
    if (p > 0 && f < hoy && !mias.some((j) => fechaLocal(Date.parse(j.entrada)) === f)) ausencias++;
  }
  const ext = extras.filter((x) => x.empleado_id === emp.id);
  return {
    programado_h: programado / 60,
    trabajado_h: mias.reduce((s, j) => s + Number(j.trabajado_min ?? (j.salida ? Math.round((Date.parse(j.salida) - Date.parse(j.entrada)) / MIN) : 0)), 0) / 60,
    extra_detectada_h: ext.reduce((s, x) => s + Number(x.detectadas_min), 0) / 60,
    extra_aprobada_h: ext.reduce((s, x) => s + Number(x.aprobadas_min ?? 0), 0) / 60,
    extra_pendiente_h: ext.filter((x) => x.estado === 'pendiente').reduce((s, x) => s + Number(x.detectadas_min), 0) / 60,
    recargo_nocturno_h: mias.reduce((s, j) => s + Number(j.recargo_nocturno_min ?? 0), 0) / 60,
    dominical_h: mias.reduce((s, j) => s + Number(j.dominical_min ?? 0), 0) / 60,
    tardes: mias.filter((j) => Number(j.tarde_min ?? 0) > 0).length,
    ausencias,
    por_revisar: mias.filter((j) => j.estado === 'revisar' || j.estado === 'sin_salida').length,
    jornadas: mias.length,
  };
}

/** Horas trabajadas por semana (lunes a domingo) que pasan la jornada máxima legal. */
export function semanasSobreLimite(jornadas: Jornada[], empleadoId: string) {
  const sem = new Map<string, number>();
  for (const j of jornadas.filter((x) => x.empleado_id === empleadoId && x.salida)) {
    const f = fechaLocal(Date.parse(j.entrada)), lunes = sumarDias(f, -((diaSemana(f) + 6) % 7));
    sem.set(lunes, (sem.get(lunes) ?? 0) + (Date.parse(j.salida!) - Date.parse(j.entrada)) / 36e5);
  }
  return [...sem].filter(([l, h]) => h > jornadaSemanal(l)).map(([lunes, horas]) => ({ lunes, horas: Math.round(horas * 10) / 10, limite: jornadaSemanal(lunes) }));
}

export const horas = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;
