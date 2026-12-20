// Festivos de Colombia (Ley 51 de 1983, "ley Emiliani"): fijos, trasladables al lunes y los que dependen de la Pascua.
// Pura: se calcula para cualquier año sin tablas que actualizar.

const iso = (d: Date) => d.toISOString().slice(0, 10);
const sumar = (d: Date, dias: number) => new Date(d.getTime() + dias * 864e5);
/** Lleva la fecha al lunes siguiente si no cae en lunes. */
const alLunes = (d: Date) => sumar(d, (8 - d.getUTCDay()) % 7);

/** Domingo de Pascua (algoritmo de Butcher / Meeus). */
export function pascua(a: number) {
  const x = a % 19, b = Math.floor(a / 100), c = a % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * x + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((x + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(a, mes - 1, dia));
}

const cache = new Map<number, Set<string>>();

/** Festivos del año como fechas AAAA-MM-DD. */
export function festivos(a: number): Set<string> {
  const ya = cache.get(a);
  if (ya) return ya;
  const f = (m: number, d: number) => new Date(Date.UTC(a, m - 1, d));
  const p = pascua(a);
  const lista = [
    f(1, 1), f(5, 1), f(7, 20), f(8, 7), f(12, 8), f(12, 25),
    ...[f(1, 6), f(3, 19), f(6, 29), f(8, 15), f(10, 12), f(11, 1), f(11, 11)].map(alLunes),
    sumar(p, -3), sumar(p, -2), // jueves y viernes santo
    sumar(p, 43), sumar(p, 64), sumar(p, 71), // Ascensión, Corpus Christi y Sagrado Corazón (ya en lunes)
  ].map(iso);
  const s = new Set(lista);
  cache.set(a, s);
  return s;
}

export const esFestivo = (fecha: string) => festivos(Number(fecha.slice(0, 4))).has(fecha);
/** Domingo o festivo: se paga con recargo dominical. */
export const esDominicalOFestivo = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0 || esFestivo(fecha);
