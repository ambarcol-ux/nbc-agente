// Caja y finanzas: movimientos, cierres, cuentas por cobrar y estado de resultados.
import type { SupabaseClient } from '@supabase/supabase-js';

export type Movimiento = { tipo: 'ingreso' | 'gasto' | 'deposito'; categoria: string; valor: number | string; metodo: string; fecha: string; sede_id?: string | null; cuenta_id?: string | null; conciliado?: boolean };

/** Efectivo esperado en caja para un día y una sede: ingresos en efectivo menos gastos en efectivo y depósitos al banco. */
export function efectivoEsperado(movs: Movimiento[], fecha: string, sedeId?: string | null) {
  return movs.filter((m) => m.fecha === fecha && m.metodo === 'efectivo' && (!sedeId || m.sede_id === sedeId))
    .reduce((s, m) => s + (m.tipo === 'ingreso' ? 1 : -1) * Number(m.valor), 0);
}

/** Estado de resultados: ingresos y gastos por categoría (los depósitos no son ni ingreso ni gasto). */
export function estadoResultados(movs: Movimiento[]) {
  const ingresos: Record<string, number> = {}, gastos: Record<string, number> = {};
  for (const m of movs) {
    if (m.categoria === 'Garantías') continue; // plata del cliente: entra y sale de caja, pero no es ingreso ni gasto
    if (m.tipo === 'ingreso') ingresos[m.categoria] = (ingresos[m.categoria] ?? 0) + Number(m.valor);
    if (m.tipo === 'gasto') gastos[m.categoria] = (gastos[m.categoria] ?? 0) + Number(m.valor);
  }
  const ti = Object.values(ingresos).reduce((a, b) => a + b, 0), tg = Object.values(gastos).reduce((a, b) => a + b, 0);
  return { ingresos, gastos, totalIngresos: ti, totalGastos: tg, utilidad: ti - tg, margen: ti ? Math.round(((ti - tg) / ti) * 100) : 0 };
}

/** Saldo de una cuenta bancaria según los movimientos que le llegan (transferencias, tarjeta y depósitos). */
export function saldoCuenta(saldoInicial: number, movs: Movimiento[], cuentaId: string, soloConciliados = false) {
  return movs.filter((m) => m.cuenta_id === cuentaId && (!soloConciliados || m.conciliado))
    .reduce((s, m) => s + (m.tipo === 'gasto' ? -1 : 1) * Number(m.valor), Number(saldoInicial));
}

/** Registra un movimiento en caja si el negocio tiene el módulo (lo usan abonos, compras y nómina). */
export async function registrarEnCaja(sb: SupabaseClient, negocioId: string, activo: boolean, m: Omit<Movimiento, 'fecha'> & { fecha?: string; descripcion?: string; origen: string; origen_id?: string }) {
  if (!activo) return;
  await sb.from('movimientos_caja').insert({ negocio_id: negocioId, fecha: m.fecha ?? new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10), ...m });
}
