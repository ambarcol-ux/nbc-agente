// Agenda de citas con Google Calendar (planes Vende y Crece).
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';
export const ALCANCES = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy';
const BOGOTA = -5; // Colombia no cambia de hora

export type Agenda = { duracion_min: number; dias: number[]; desde: string; hasta: string };

export function urlConexion(negocioId: string, origen: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: `${origen}/api/google/callback`, response_type: 'code',
    scope: ALCANCES, access_type: 'offline', prompt: 'consent', state: negocioId,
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
    refresh_token: refresh, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: 'refresh_token',
  }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google: ${j.error_description ?? j.error}`);
  return j.access_token as string;
}

const aBogota = (d: Date) => new Date(d.getTime() + BOGOTA * 3600e3);
const deBogota = (anio: number, mes: number, dia: number, hh: number, mm: number) => new Date(Date.UTC(anio, mes, dia, hh - BOGOTA, mm));

/** Horarios libres desde una fecha, según el horario del negocio y lo ocupado en su calendario. */
export async function horariosLibres(refresh: string, calendario: string, agenda: Agenda, desde: Date, cuantos = 6) {
  const token = await acceso(refresh);
  const hasta = new Date(desde.getTime() + 14 * 864e5);
  const r = await fetch(`${API}/freeBusy`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeMin: desde.toISOString(), timeMax: hasta.toISOString(), timeZone: 'America/Bogota', items: [{ id: calendario }] }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google freeBusy: ${JSON.stringify(j.error)}`);
  const ocupado: { start: string; end: string }[] = j.calendars?.[calendario]?.busy ?? [];
  const [dh, dm] = agenda.desde.split(':').map(Number), [hh, hm] = agenda.hasta.split(':').map(Number);
  const libres: Date[] = [];
  const minimo = new Date(Math.max(desde.getTime(), Date.now() + 2 * 3600e3)); // al menos 2 horas de anticipación
  for (let d = 0; d < 14 && libres.length < cuantos; d++) {
    const local = aBogota(new Date(desde.getTime() + d * 864e5));
    if (!agenda.dias.includes(local.getUTCDay())) continue;
    for (let t = dh * 60 + dm; t + agenda.duracion_min <= hh * 60 + hm && libres.length < cuantos; t += agenda.duracion_min) {
      const ini = deBogota(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), Math.floor(t / 60), t % 60);
      const fin = new Date(ini.getTime() + agenda.duracion_min * 60e3);
      if (ini < minimo) continue;
      if (ocupado.some((o) => ini < new Date(o.end) && fin > new Date(o.start))) continue;
      libres.push(ini);
    }
  }
  return libres;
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
