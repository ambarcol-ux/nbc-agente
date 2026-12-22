// Recordatorios de pago: cuándo toca avisar. Puro, sin base de datos.
import { diasEntre, hoyBogota, sumarDias } from './lotes.ts';
import { esDominicalOFestivo } from './festivos.ts';

export type ConfigCobranza = { plantilla: string | null; como_pagar: string | null; dias_antes: number; cada_dias: number; max_vencidos: number };
export const CONFIG_BASE: ConfigCobranza = { plantilla: null, como_pagar: null, dias_antes: 3, cada_dias: 7, max_vencidos: 4 };
export type Pendiente = { vence: string; estado: string; aviso_previo_at: string | null; aviso_vencido_at: string | null; avisos_vencido: number };

/** Horario legal para cobrar (Ley 2300 de 2023): lunes a viernes 7 a. m. a 7 p. m., sábado 8 a. m. a 3 p. m., nunca domingos ni festivos. */
export function horarioDeCobro(ms = Date.now()) {
  if (esDominicalOFestivo(hoyBogota(ms))) return false;
  const b = new Date(ms - 5 * 3600e3), h = b.getUTCHours();
  return b.getUTCDay() === 6 ? h >= 8 && h < 15 : h >= 7 && h < 19;
}

/** Qué aviso toca hoy: uno antes de vencer y, ya vencido, cada tantos días hasta el máximo. */
export function avisoQueToca(p: Pendiente, c: ConfigCobranza, hoy: string): 'previo' | 'vencido' | null {
  if (p.estado !== 'pendiente') return null;
  if (p.vence >= hoy) return !p.aviso_previo_at && p.vence <= sumarDias(hoy, c.dias_antes) ? 'previo' : null;
  if (p.avisos_vencido >= c.max_vencidos) return null;
  return !p.aviso_vencido_at || diasEntre(hoyBogota(Date.parse(p.aviso_vencido_at)), hoy) >= c.cada_dias ? 'vencido' : null;
}

/** Ya se le escribió hoy (máximo un aviso por día). */
export const avisadoHoy = (p: Pendiente, hoy: string) => [p.aviso_previo_at, p.aviso_vencido_at].some((a) => a && hoyBogota(Date.parse(a)) === hoy);

/** Celular colombiano o internacional en el formato de WhatsApp (solo dígitos). null si no sirve. */
export function telefonoWa(t: string) {
  const d = t.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('3')) return `57${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** Las variables de una plantilla de Meta no aceptan saltos de línea ni espacios seguidos. */
export const unaLinea = (t: string) => t.replace(/\s+/g, ' ').trim();
