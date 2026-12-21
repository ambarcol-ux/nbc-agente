// PIN de marcación: se guarda como hash (scrypt con sal), nunca en texto plano.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const PREFIJO = 's1$';

/** PIN válido: de 4 a 8 dígitos. */
export const pinValido = (pin: string) => /^\d{4,8}$/.test(pin);

export const esHash = (guardado: string | null | undefined) => !!guardado && guardado.startsWith(PREFIJO);

export function hashPin(pin: string): string {
  const sal = randomBytes(16);
  return PREFIJO + sal.toString('hex') + '$' + scryptSync(pin, sal, 32).toString('hex');
}

/** Compara en tiempo constante. Acepta también los PIN viejos en texto plano para migrarlos al primer uso. */
export function pinCoincide(guardado: string | null | undefined, intento: string): boolean {
  if (!guardado || !intento) return false;
  if (esHash(guardado)) {
    const [sal, hash] = guardado.slice(PREFIJO.length).split('$');
    if (!sal || !hash) return false;
    const esperado = Buffer.from(hash, 'hex');
    const calculado = scryptSync(intento, Buffer.from(sal, 'hex'), esperado.length);
    return esperado.length === calculado.length && timingSafeEqual(esperado, calculado);
  }
  const a = Buffer.from(guardado), b = Buffer.from(intento);
  return a.length === b.length && timingSafeEqual(a, b);
}
