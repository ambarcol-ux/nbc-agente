// Punto de venta: totales, pagos (también mixtos), devuelta y cuadre del turno de caja. Puro: se prueba solo.

export const METODOS: Record<string, string> = { efectivo: 'Efectivo', nequi: 'Nequi / Daviplata', transferencia: 'Transferencia', tarjeta: 'Tarjeta' };
export const BILLETES = [2000, 5000, 10000, 20000, 50000, 100000];

export type ItemVenta = { producto_id: string | null; nombre: string; precio: number; cantidad: number };
export type Pago = { metodo: string; valor: number };

const r = (x: number) => Math.round(x);

/** Subtotal, descuento (en pesos o en %) y total. El descuento nunca supera el subtotal. */
export function totales(items: ItemVenta[], descuento: { valor?: number; pct?: number } = {}) {
  const subtotal = r(items.reduce((s, i) => s + Number(i.precio) * Number(i.cantidad), 0));
  const d = descuento.pct ? r((subtotal * Math.min(100, Math.max(0, descuento.pct))) / 100) : r(Math.max(0, descuento.valor ?? 0));
  const desc = Math.min(subtotal, d);
  return { subtotal, descuento: desc, total: subtotal - desc };
}

/**
 * Valida los pagos contra el total. Solo el efectivo puede pasarse (se devuelve la diferencia);
 * los pagos electrónicos no pueden superar el total. Devuelve lo que entra a caja por medio de pago.
 */
export function cobrar(total: number, pagos: Pago[]) {
  const limpios = pagos.filter((p) => METODOS[p.metodo] && Number(p.valor) > 0).map((p) => ({ metodo: p.metodo, valor: r(Number(p.valor)) }));
  const efectivo = limpios.filter((p) => p.metodo === 'efectivo').reduce((s, p) => s + p.valor, 0);
  const otros = limpios.filter((p) => p.metodo !== 'efectivo').reduce((s, p) => s + p.valor, 0);
  if (otros > total) throw new Error('Los pagos con tarjeta, transferencia o Nequi no pueden pasar el total');
  if (efectivo + otros < total) throw new Error(`Faltan ${(total - efectivo - otros).toLocaleString('es-CO')} pesos`);
  const cambio = efectivo + otros - total;
  // Lo que queda en caja por medio: el efectivo es lo recibido menos la devuelta
  const porMetodo: Record<string, number> = {};
  for (const p of limpios) porMetodo[p.metodo] = (porMetodo[p.metodo] ?? 0) + p.valor;
  if (cambio) porMetodo.efectivo -= cambio;
  if (porMetodo.efectivo === 0) delete porMetodo.efectivo;
  return { recibido: efectivo + otros, cambio, aplicado: Object.entries(porMetodo).map(([metodo, valor]) => ({ metodo, valor })) as Pago[] };
}

export type VentaResumen = { estado: string; total: number | string; aplicado: Pago[] | null; items: ItemVenta[]; created_at?: string };

/** Ventas del turno o del día por medio de pago, sin las anuladas. */
export function porMetodo(ventas: VentaResumen[]) {
  const out: Record<string, number> = {};
  for (const v of ventas.filter((x) => x.estado === 'pagada')) for (const p of v.aplicado ?? []) out[p.metodo] = (out[p.metodo] ?? 0) + Number(p.valor);
  return out;
}

/** Efectivo esperado al cerrar el turno: la base más el efectivo de las ventas pagadas. */
export const efectivoTurno = (base: number, ventas: VentaResumen[]) => Number(base) + (porMetodo(ventas).efectivo ?? 0);

/** Productos más vendidos (unidades y valor). */
export function masVendidos(ventas: VentaResumen[], n = 5) {
  const m = new Map<string, { nombre: string; unidades: number; valor: number }>();
  for (const v of ventas.filter((x) => x.estado === 'pagada')) for (const i of v.items) {
    const k = i.producto_id ?? i.nombre, a = m.get(k) ?? { nombre: i.nombre, unidades: 0, valor: 0 };
    a.unidades += Number(i.cantidad); a.valor += Number(i.precio) * Number(i.cantidad); m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.valor - a.valor).slice(0, n);
}

export const numeroVenta = (n: number) => `V-${String(n).padStart(6, '0')}`;
