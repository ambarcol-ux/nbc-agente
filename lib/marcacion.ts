// Marcar entrada o salida. Lo usan el QR de la sede (celular del empleado) y el equipo del negocio (panel).
// La hora la pone el servidor; entrada o salida lo decide el servidor según haya una jornada abierta.
import type { SupabaseClient } from '@supabase/supabase-js';
import { esHash, hashPin, pinCoincide } from './pin.ts';
import { createHash } from 'node:crypto';
import { analizarJornada, evaluarUbicacion, tardanza, fechaLocal, type Excepcion, type Horario, type Ubicacion } from './asistencia.ts';

export const CONFIG_BASE = { tolerancia_min: 10, minimo_extra_min: 15, max_jornada_h: 16, exigir_ubicacion: true, max_precision_m: 100 };
export type Config = typeof CONFIG_BASE;

export const hashDispositivo = (token: string) => createHash('sha256').update(token).digest('hex');

export async function configDe(sb: SupabaseClient, negocioId: string): Promise<Config> {
  const { data } = await sb.from('asistencia_config').select('*').eq('negocio_id', negocioId).maybeSingle();
  return { ...CONFIG_BASE, ...(data ?? {}) };
}

export async function horariosDe(sb: SupabaseClient, negocioId: string, empleadoId?: string) {
  let h = sb.from('horarios').select('empleado_id, dia_semana, inicio, fin').eq('negocio_id', negocioId);
  let e = sb.from('horario_excepciones').select('id, empleado_id, fecha, inicio, fin').eq('negocio_id', negocioId);
  if (empleadoId) { h = h.eq('empleado_id', empleadoId); e = e.eq('empleado_id', empleadoId); }
  const [{ data: hs }, { data: ex }] = await Promise.all([h, e]);
  const corta = (t: string | null) => (t ? String(t).slice(0, 5) : null);
  return {
    horarios: (hs ?? []).map((x) => ({ ...x, inicio: corta(x.inicio)!, fin: corta(x.fin)! })) as Horario[],
    excepciones: (ex ?? []).map((x) => ({ ...x, inicio: corta(x.inicio), fin: corta(x.fin) })) as Excepcion[],
  };
}

export type Marca = {
  negocioId: string; empleadoId: string; sedeId: string | null; origen: 'qr' | 'panel';
  pos?: Ubicacion | null; dispositivo?: string | null; ahora?: number;
};
export type Resultado = { ok: true; tipo: 'entrada' | 'salida'; hora: string; estado: string; aviso?: string; extra_min?: number; trabajado_min?: number } | { ok: false; motivo: string };

const rechazar = async (sb: SupabaseClient, m: Marca, motivo: string, detalle?: string, distancia?: number | null) => {
  await sb.from('intentos_marcacion').insert({ negocio_id: m.negocioId, sede_id: m.sedeId, empleado_id: m.empleadoId, motivo, detalle: detalle ?? null, distancia_m: distancia ?? null });
  return { ok: false as const, motivo: detalle ?? motivo };
};

/** Cierra (o recalcula) una jornada: guarda el análisis y crea la solicitud de horas extra si las hay. */
export async function cerrarJornada(sb: SupabaseClient, negocioId: string, j: { id: string; empleado_id: string; entrada: string }, salida: number, extra: Record<string, unknown> = {}) {
  const cfg = await configDe(sb, negocioId);
  const { horarios, excepciones } = await horariosDe(sb, negocioId, j.empleado_id);
  const a = analizarJornada(Date.parse(j.entrada), salida, horarios, excepciones, { minimoExtra: cfg.minimo_extra_min, tolerancia: cfg.tolerancia_min });
  await sb.from('asistencias').update({ salida: new Date(salida).toISOString(), programado_min: a.programado_min, trabajado_min: a.trabajado_min, tarde_min: a.tarde_min,
    recargo_nocturno_min: a.recargo_nocturno_min, dominical_min: a.dominical_min, ...extra }).eq('id', j.id).eq('negocio_id', negocioId);
  const { data: ya } = await sb.from('horas_extra').select('id, estado').eq('asistencia_id', j.id).maybeSingle();
  const fila = { detectadas_min: a.extra_total_min, diurna_min: a.extra_diurna_min, nocturna_min: a.extra_nocturna_min, diurna_dom_min: a.extra_diurna_dom_min, nocturna_dom_min: a.extra_nocturna_dom_min, fecha: fechaLocal(Date.parse(j.entrada)) };
  if (ya) {
    // Una corrección vuelve a dejar la solicitud pendiente (si no se pasó a nómina) o la quita si ya no hay extra
    if (ya.estado === 'pendiente' || a.extra_total_min === 0) {
      if (a.extra_total_min === 0) await sb.from('horas_extra').delete().eq('id', ya.id).eq('en_nomina', false);
      else await sb.from('horas_extra').update(fila).eq('id', ya.id);
    } else await sb.from('horas_extra').update({ ...fila, estado: 'pendiente', aprobadas_min: null, aprobado: null, decidido_at: null, decidido_por: null, nota: 'Jornada corregida: revisar de nuevo' }).eq('id', ya.id).eq('en_nomina', false);
  } else if (a.extra_total_min > 0) {
    await sb.from('horas_extra').insert({ ...fila, negocio_id: negocioId, empleado_id: j.empleado_id, asistencia_id: j.id });
  }
  return a;
}

export async function marcar(sb: SupabaseClient, m: Marca): Promise<Resultado> {
  const ahora = m.ahora ?? Date.now();
  const cfg = await configDe(sb, m.negocioId);
  // Ubicación (solo si se marca desde el QR; el panel lo usa el equipo dentro del negocio)
  let geo: { estado: 'ok' | 'revisar' | 'rechazo'; distancia: number | null; motivo?: string } = { estado: 'ok', distancia: null };
  if (m.origen === 'qr' && m.sedeId) {
    const { data: sede } = await sb.from('sedes').select('lat, lng, radio_m').eq('id', m.sedeId).single();
    geo = evaluarUbicacion(sede ?? { lat: null, lng: null, radio_m: null }, m.pos ?? null, { exigir: cfg.exigir_ubicacion, maxPrecision: cfg.max_precision_m });
    if (geo.estado === 'rechazo') return rechazar(sb, m, 'ubicacion', geo.motivo, geo.distancia);
  }
  const { data: ultimas } = await sb.from('asistencias').select('id, empleado_id, entrada, salida, estado, sede_id, dispositivo_hash').eq('empleado_id', m.empleadoId).eq('negocio_id', m.negocioId).order('entrada', { ascending: false }).limit(5);
  const lista = ultimas ?? [];
  const ultima = lista[0];
  const ultimaHora = ultima ? Date.parse(ultima.salida ?? ultima.entrada) : 0;
  if (ahora - ultimaHora < 60e3) return rechazar(sb, m, 'duplicado', 'Ya marcaste hace menos de un minuto');

  const avisos: string[] = [];
  if (geo.estado === 'revisar' && geo.motivo) avisos.push(geo.motivo);
  const disp = m.dispositivo ? hashDispositivo(m.dispositivo) : null;
  const anterior = lista.find((x) => x.dispositivo_hash)?.dispositivo_hash;
  if (m.origen === 'qr' && disp && anterior && anterior !== disp) avisos.push('Marcó desde otro celular');

  let abierta = lista.find((x) => !x.salida && x.estado !== 'sin_salida');
  if (abierta && ahora - Date.parse(abierta.entrada) > cfg.max_jornada_h * 36e5) {
    // Salida olvidada: queda por revisar sin hora de salida (nunca se inventa una) y esta marcación abre otra jornada
    await sb.from('asistencias').update({ estado: 'sin_salida', motivo_revision: `Sin salida: pasaron más de ${cfg.max_jornada_h} horas` }).eq('id', abierta.id);
    abierta = undefined;
  }
  const geoCampos = (s: 'entrada' | 'salida') => ({ [`lat_${s}`]: m.pos?.lat ?? null, [`lng_${s}`]: m.pos?.lng ?? null, [`distancia_${s}_m`]: geo.distancia, [`precision_${s}_m`]: m.pos ? Math.round(m.pos.precision) : null });

  if (abierta) {
    if (m.sedeId && abierta.sede_id && m.sedeId !== abierta.sede_id) avisos.push('Salió en una sede distinta a la de entrada');
    const extra: Record<string, unknown> = { sede_salida_id: m.sedeId, ...geoCampos('salida') };
    if (avisos.length) Object.assign(extra, { estado: 'revisar', motivo_revision: avisos.join('. ') });
    const a = await cerrarJornada(sb, m.negocioId, abierta, ahora, extra);
    return { ok: true, tipo: 'salida', hora: new Date(ahora).toISOString(), estado: avisos.length ? 'revisar' : 'ok', aviso: avisos.join('. ') || undefined, extra_min: a.extra_total_min, trabajado_min: a.trabajado_min };
  }
  const { horarios, excepciones } = await horariosDe(sb, m.negocioId, m.empleadoId);
  const tarde = tardanza(ahora, horarios, excepciones, cfg.tolerancia_min);
  const estado = avisos.length ? 'revisar' : 'ok';
  const { error } = await sb.from('asistencias').insert({ negocio_id: m.negocioId, empleado_id: m.empleadoId, entrada: new Date(ahora).toISOString(), sede_id: m.sedeId, origen: m.origen,
    estado, motivo_revision: avisos.join('. ') || null, dispositivo_hash: disp, tarde_min: tarde, ...geoCampos('entrada') });
  // El índice único impide dos jornadas abiertas aunque lleguen dos marcaciones al tiempo
  if (error) return rechazar(sb, m, 'duplicado', 'Ya tienes una entrada registrada');
  if (tarde) avisos.push(`Llegada ${tarde} min tarde`);
  return { ok: true, tipo: 'entrada', hora: new Date(ahora).toISOString(), estado, aviso: avisos.join('. ') || undefined };
}

/** Comprueba el PIN y bloquea 15 minutos tras 5 intentos fallidos. */
export async function verificarPin(sb: SupabaseClient, negocioId: string, empleado: { id: string; pin: string | null }, pin: string, sedeId: string | null) {
  const desde = new Date(Date.now() - 15 * 60e3).toISOString();
  const { count } = await sb.from('intentos_marcacion').select('id', { count: 'exact', head: true }).eq('empleado_id', empleado.id).eq('motivo', 'pin').gte('created_at', desde);
  if ((count ?? 0) >= 5) return 'Demasiados intentos con PIN errado. Espera 15 minutos o pide ayuda a tu administrador';
  if (!empleado.pin) return 'Aún no tienes PIN. Pídeselo a tu administrador';
  if (!pinCoincide(empleado.pin, pin)) {
    await sb.from('intentos_marcacion').insert({ negocio_id: negocioId, sede_id: sedeId, empleado_id: empleado.id, motivo: 'pin', detalle: 'PIN incorrecto' });
    return 'PIN incorrecto';
  }
  // PIN viejo en texto plano: se guarda como hash ahora que se sabe que es el correcto
  if (!esHash(empleado.pin)) await sb.from('empleados').update({ pin: hashPin(pin) }).eq('id', empleado.id).eq('negocio_id', negocioId);
  return null;
}
