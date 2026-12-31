// Agenda de citas (módulo Agenda y citas): agenda interna del panel y, si el negocio la conecta, Google Calendar.
import type { SupabaseClient } from '@supabase/supabase-js';
import { abrir } from './cifrado.ts';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';
export const ALCANCES = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy';
const BOGOTA = -5; // Colombia no cambia de hora

export type Agenda = { duracion_min: number; dias: number[]; desde: string; hasta: string };

/** state = id del negocio + número de un solo uso que también va en una cookie (evita conexiones forzadas, CSRF de OAuth). */
export function urlConexion(negocioId: string, origen: string, nonce: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: `${origen}/api/google/callback`, response_type: 'code',
    scope: ALCANCES, access_type: 'offline', prompt: 'consent', state: `${negocioId}.${nonce}`,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function cambiarCodigo(code: string, origen: string) {
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
    code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${origen}/api/google/callback`, grant_type: 'authorization_code',
  }) });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error(`Google no devolvió el permiso: ${j.error_description ?? j.error ?? 'sin refresh_token'}`);
  return j.refresh_token as string;
}

async function acceso(refresh: string) {
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
    refresh_token: abrir(refresh), client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: 'refresh_token',
  }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google: ${j.error_description ?? j.error}`);
  return j.access_token as string;
}

const aBogota = (d: Date) => new Date(d.getTime() + BOGOTA * 3600e3);
const deBogota = (anio: number, mes: number, dia: number, hh: number, mm: number) => new Date(Date.UTC(anio, mes, dia, hh - BOGOTA, mm));

/** Horarios libres según el horario del negocio y lo ocupado. Pura: se puede probar sola. */
export function calcularLibres(agenda: Agenda, ocupado: { start: string; end: string }[], desde: Date, cuantos = 6, ahora = Date.now(), duracion = agenda.duracion_min) {
  const [dh, dm] = agenda.desde.split(':').map(Number), [hh, hm] = agenda.hasta.split(':').map(Number);
  const libres: Date[] = [];
  const minimo = new Date(Math.max(desde.getTime(), ahora + 2 * 3600e3)); // al menos 2 horas de anticipación
  for (let d = 0; d < 14 && libres.length < cuantos; d++) {
    const local = aBogota(new Date(desde.getTime() + d * 864e5));
    if (!agenda.dias.includes(local.getUTCDay())) continue;
    for (let t = dh * 60 + dm; t + duracion <= hh * 60 + hm && libres.length < cuantos; t += agenda.duracion_min) {
      const ini = deBogota(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), Math.floor(t / 60), t % 60);
      const fin = new Date(ini.getTime() + duracion * 60e3);
      if (ini < minimo) continue;
      if (ocupado.some((o) => ini < new Date(o.end) && fin > new Date(o.start))) continue;
      libres.push(ini);
    }
  }
  return libres;
}

/** Horarios libres en Google Calendar. */
export async function horariosLibres(refresh: string, calendario: string, agenda: Agenda, desde: Date, cuantos = 6) {
  const token = await acceso(refresh);
  const hasta = new Date(desde.getTime() + 14 * 864e5);
  const r = await fetch(`${API}/freeBusy`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeMin: desde.toISOString(), timeMax: hasta.toISOString(), timeZone: 'America/Bogota', items: [{ id: calendario }] }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google freeBusy: ${JSON.stringify(j.error)}`);
  return calcularLibres(agenda, j.calendars?.[calendario]?.busy ?? [], desde, cuantos);
}

export type NegocioAgenda = { id: string; google_refresh_token: string | null; google_calendario: string | null; agenda: Agenda };

/** Horarios libres: con Google si está conectado; si no, con las citas de la agenda interna. */
export async function libres(sb: SupabaseClient, n: NegocioAgenda, desde: Date, cuantos = 6, sedeId?: string | null) {
  if (n.google_refresh_token) return horariosLibres(n.google_refresh_token, n.google_calendario || 'primary', n.agenda, desde, cuantos);
  let q = sb.from('citas').select('inicio, fin').eq('negocio_id', n.id).eq('estado', 'agendada')
    .gte('fin', desde.toISOString()).lte('inicio', new Date(desde.getTime() + 15 * 864e5).toISOString());
  if (sedeId) q = q.eq('sede_id', sedeId);
  const { data } = await q;
  return calcularLibres(n.agenda, (data ?? []).map((c) => ({ start: c.inicio, end: c.fin })), desde, cuantos);
}

/** Crea la cita (y el evento en Google si está conectado). Devuelve la cita con su código de llegada. */
export async function reservar(sb: SupabaseClient, n: NegocioAgenda, c: { contacto_id: string; inicio: Date; servicio?: string | null; servicio_id?: string | null; minutos?: number; sede_id?: string | null; primera_visita?: boolean; origen?: string; titulo: string; detalle: string }) {
  const minutos = c.minutos ?? n.agenda.duracion_min;
  let fin = new Date(c.inicio.getTime() + minutos * 60e3), google: string | null = null;
  if (n.google_refresh_token) { const ev = await crearEvento(n.google_refresh_token, n.google_calendario || 'primary', c.inicio, minutos, c.titulo, c.detalle); fin = ev.fin; google = ev.id; }
  const codigo = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const { data, error } = await sb.from('citas').insert({
    negocio_id: n.id, contacto_id: c.contacto_id, servicio: c.servicio || null, servicio_id: c.servicio_id ?? null, inicio: c.inicio.toISOString(), fin: fin.toISOString(),
    google_evento_id: google, sede_id: c.sede_id ?? null, primera_visita: !!c.primera_visita, origen: c.origen ?? 'chat', codigo_llegada: codigo,
  }).select('id, codigo_llegada, inicio, fin').single();
  if (error || !data) { console.error('[agenda]', error?.message); throw new Error('No se pudo crear la cita'); }
  return data as { id: string; codigo_llegada: string; inicio: string; fin: string };
}

export async function crearEvento(refresh: string, calendario: string, inicio: Date, minutos: number, titulo: string, detalle: string) {
  const token = await acceso(refresh);
  const fin = new Date(inicio.getTime() + minutos * 60e3);
  const r = await fetch(`${API}/calendars/${encodeURIComponent(calendario)}/events`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ summary: titulo, description: detalle, start: { dateTime: inicio.toISOString(), timeZone: 'America/Bogota' }, end: { dateTime: fin.toISOString(), timeZone: 'America/Bogota' } }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google evento: ${JSON.stringify(j.error)}`);
  return { id: j.id as string, fin };
}

export const textoHora = (d: Date) => d.toLocaleString('es-CO', { timeZone: 'America/Bogota', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Hora corta para botones (Instagram permite 20 caracteres): "mié 18 dic 9:00 am" */
export function textoCorto(d: Date) {
  const l = new Date(d.getTime() + BOGOTA * 3600e3);
  const dias = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const h = l.getUTCHours(), m = l.getUTCMinutes();
  return `${dias[l.getUTCDay()]} ${l.getUTCDate()} ${meses[l.getUTCMonth()]} ${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;
}
