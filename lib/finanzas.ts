// Reparto de la alianza según la propuesta (todo antes de IVA).
import type { Plan } from './planes';

// Mismos valores de lib/planes.ts (sin importarlos, para poder probar este archivo solo)
const IMPL: Record<Plan, number> = { responde: 490000, vende: 890000, crece: 1890000 };
const MENS: Record<Plan, number> = { responde: 149000, vende: 299000, crece: 890000 };

/** Costo técnico y de soporte mensual que va primero al aliado tecnológico. */
export const COSTO_TECNICO: Record<Plan, number> = { responde: 55000, vende: 100000, crece: 200000 };
/** Crece: licencias (Canva Pro, Claude Pro, Higgsfield) y reunión mensual van primero a NBC. */
export const CRECE_LICENCIAS = 185000;
export const CRECE_REUNION_MES = 150000;
/** Crece: la reunión de arranque de la implementación es de NBC. */
export const CRECE_REUNION_ARRANQUE = 150000;

export type Reparto = { tecnologia: number; nbc: number; fondoPauta: number };

export function repartoImplementacion(plan: Plan, valor = IMPL[plan]): Reparto {
  const arranque = plan === 'crece' ? Math.min(CRECE_REUNION_ARRANQUE, valor) : 0;
  const resto = valor - arranque;
  return { tecnologia: Math.round(resto * 0.6), nbc: arranque + Math.round(resto * 0.4), fondoPauta: 0 };
}

/** Mensualidad: primero los costos de cada parte, luego un % al fondo de pauta y el resto 50/50. */
export function repartoMensualidad(plan: Plan, valor = MENS[plan], pctFondo = 10): Reparto {
  const tec = Math.min(COSTO_TECNICO[plan], valor);
  const nbcPrimero = plan === 'crece' ? Math.min(CRECE_LICENCIAS + CRECE_REUNION_MES, valor - tec) : 0;
  const resto = valor - tec - nbcPrimero;
  const fondo = Math.round(resto * pctFondo / 100);
  const mitad = (resto - fondo) / 2;
  return { tecnologia: tec + Math.round(mitad), nbc: nbcPrimero + Math.round(mitad), fondoPauta: fondo };
}

/** Conversaciones extra y otros cobros: 50/50. */
export const repartoExtras = (valor: number): Reparto => ({ tecnologia: Math.round(valor / 2), nbc: Math.round(valor / 2), fondoPauta: 0 });

/** Comisión por referir un cliente grande al software del aliado (sugerido: 20 % implementación + 15 % mensualidad). */
export const comisionReferido = (r: { implementacion: number | null; mensualidad: number | null; pct_implementacion: number; pct_mensualidad: number }) => ({
  unaVez: Math.round((r.implementacion ?? 0) * r.pct_implementacion / 100),
  mensual: Math.round((r.mensualidad ?? 0) * r.pct_mensualidad / 100),
});
