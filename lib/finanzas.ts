// Reparto de la alianza según la propuesta (todo antes de IVA).
import type { Plan } from './planes';

// Mismos valores de lib/planes.ts (sin importarlos, para poder probar este archivo solo)
const IMPL: Record<Plan, number> = { responde: 490000, crece: 1000000, modulos: 0 };
const MENS: Record<Plan, number> = { responde: 150000, crece: 300000, modulos: 0 };

/** Costo técnico y de soporte mensual que va primero al aliado tecnológico (IA, voz, mensajes, soporte e infraestructura). */
export const COSTO_TECNICO: Record<Plan, number> = { responde: 75000, crece: 111000, modulos: 0 };
/** Costo mensual estimado de cada módulo (soporte + infraestructura + IA). Va primero al aliado tecnológico. */
export const COSTO_MODULO: Record<string, number> = {
  remarketing: 23000, pauta: 20000, pagos: 11000, alertas: 5000, inventario: 23000, agenda: 13000, contratos: 20000, caja: 18000,
  facturacion: 18000, personas: 18000, gerencial: 11000, marketing: 20000, proveedores: 11000, aliados: 18000, produccion: 20000, sede: 10000, lotes: 20000, cobranza: 11000, alquiler: 20000, catalogos: 11000,
};

export type Reparto = { tecnologia: number; nbc: number; fondoPauta: number };

export function repartoImplementacion(plan: Plan, valor = IMPL[plan]): Reparto {
  void plan;
  return { tecnologia: Math.round(valor * 0.6), nbc: valor - Math.round(valor * 0.6), fondoPauta: 0 };
}

/** Mensualidad: primero los costos de cada parte, luego un % al fondo de pauta y el resto 50/50. */
export function repartoMensualidad(plan: Plan, valor = MENS[plan], pctFondo = 10): Reparto {
  return repartirTrasCosto(valor, COSTO_TECNICO[plan], pctFondo);
}

function repartirTrasCosto(valor: number, costo: number, pctFondo: number): Reparto {
  const tec = Math.min(costo, valor);
  const resto = valor - tec;
  const fondo = Math.round(resto * pctFondo / 100);
  const mitad = Math.round((resto - fondo) / 2);
  return { tecnologia: tec + mitad, nbc: resto - fondo - mitad, fondoPauta: fondo };
}

/** Mensualidad de un módulo o de una sede adicional: primero su costo y luego igual que el plan.
 *  SUPUESTO: falta acordar con NBC el reparto de los módulos; por ahora se usa la misma regla de la mensualidad. */
export function repartoModulo(modulo: string, valor: number, pctFondo = 10): Reparto {
  return repartirTrasCosto(valor, COSTO_MODULO[modulo] ?? 0, pctFondo);
}

/** Implementación de un módulo: 60/40 como la del plan. */
export const repartoImplementacionModulo = (valor: number): Reparto => repartoImplementacion('responde', valor);

/** Conversaciones extra y otros cobros: 50/50. */
export const repartoExtras = (valor: number): Reparto => ({ tecnologia: Math.round(valor / 2), nbc: Math.round(valor / 2), fondoPauta: 0 });

/** Comisión por referir un cliente grande al software del aliado (sugerido: 20 % implementación + 15 % mensualidad). */
export const comisionReferido = (r: { implementacion: number | null; mensualidad: number | null; pct_implementacion: number; pct_mensualidad: number }) => ({
  unaVez: Math.round((r.implementacion ?? 0) * r.pct_implementacion / 100),
  mensual: Math.round((r.mensualidad ?? 0) * r.pct_mensualidad / 100),
});
