// Punto de venta en el servidor: registra la venta, descuenta el inventario de la sede y la lleva a la caja.
import type { SupabaseClient } from '@supabase/supabase-js';
import { cobrar, numeroVenta, totales, type ItemVenta, type Pago } from './pos.ts';
import { mover } from './inventario.ts';
import { registrarEnCaja } from './caja.ts';
import type { Modulo } from './modulos.ts';

export type DatosVenta = { sedeId: string; items: { producto_id: string; cantidad: number }[]; descuento?: { valor?: number; pct?: number }; pagos: Pago[]; cliente_nombre?: string | null; cliente_documento?: string | null };

/** Turno de caja abierto de la sede (o null). */
export async function turnoAbierto(sb: SupabaseClient, negocioId: string, sedeId: string) {
  const { data } = await sb.from('pos_turnos').select('*').eq('negocio_id', negocioId).eq('sede_id', sedeId).is('cerrado_at', null).maybeSingle();
  return data;
}

/** Productos con control de existencias: los que tienen alguna fila de existencias. */
async function stockDe(sb: SupabaseClient, negocioId: string, ids: string[]) {
  const { data } = await sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', negocioId).in('producto_id', ids);
  return data ?? [];
}

export async function registrarVenta(sb: SupabaseClient, negocioId: string, modulos: Set<Modulo>, d: DatosVenta, vendedorId: string | null) {
  if (!d.items.length) throw new Error('La venta está vacía');
  const turno = await turnoAbierto(sb, negocioId, d.sedeId);
  if (!turno) throw new Error('Abre la caja de esta sede antes de vender');
  // Los precios salen de la base, nunca del navegador
  const ids = [...new Set(d.items.map((i) => i.producto_id))];
  const { data: prods } = await sb.from('productos').select('id, nombre, precio, activo').eq('negocio_id', negocioId).in('id', ids);
  const items: ItemVenta[] = d.items.map((i) => {
    const p = (prods ?? []).find((x) => x.id === i.producto_id);
    const cantidad = Number(i.cantidad);
    if (!p || !p.activo) throw new Error('Un producto ya no está disponible');
    if (!(cantidad > 0) || cantidad > 10000) throw new Error('Cantidad no válida');
    return { producto_id: p.id, nombre: p.nombre, precio: Number(p.precio), cantidad };
  });
  const stock = await stockDe(sb, negocioId, ids);
  for (const i of items) {
    const filas = stock.filter((s) => s.producto_id === i.producto_id);
    if (!filas.length) continue; // sin control de existencias (platos, servicios)
    const aqui = filas.find((s) => s.sede_id === d.sedeId);
    const libres = aqui ? Number(aqui.cantidad) - Number(aqui.en_mantenimiento) : 0;
    const pedido = items.filter((x) => x.producto_id === i.producto_id).reduce((s, x) => s + x.cantidad, 0);
    if (pedido > libres) throw new Error(`Solo quedan ${libres} de ${i.nombre} en esta sede`);
  }
  const t = totales(items, d.descuento);
  const c = cobrar(t.total, d.pagos);
  // Consecutivo por negocio; si dos cajas cobran al tiempo, el índice único obliga a tomar el siguiente
  let venta: { id: string; numero: number } | null = null;
  for (let intento = 0; intento < 4 && !venta; intento++) {
    const { data: ult } = await sb.from('pos_ventas').select('numero').eq('negocio_id', negocioId).order('numero', { ascending: false }).limit(1).maybeSingle();
    const numero = Number(ult?.numero ?? 0) + 1;
    const { data, error } = await sb.from('pos_ventas').insert({ negocio_id: negocioId, sede_id: d.sedeId, turno_id: turno.id, numero, items, ...t, pagos: d.pagos.filter((p) => Number(p.valor) > 0),
      aplicado: c.aplicado, recibido: c.recibido, cambio: c.cambio, cliente_nombre: d.cliente_nombre || null, cliente_documento: d.cliente_documento || null, vendedor_id: vendedorId }).select('id, numero').single();
    if (data) venta = data;
    else if (error && error.code !== '23505') throw new Error('No se pudo guardar la venta');
  }
  if (!venta) throw new Error('No se pudo numerar la venta, intenta de nuevo');
  for (const i of items) if (stock.some((s) => s.producto_id === i.producto_id))
    await mover(sb, negocioId, { producto_id: i.producto_id!, sede_id: d.sedeId, tipo: 'salida', cantidad: i.cantidad, nota: `Venta ${numeroVenta(venta.numero)}`, origen: 'venta', user_id: vendedorId });
  for (const p of c.aplicado)
    await registrarEnCaja(sb, negocioId, modulos.has('caja'), { tipo: 'ingreso', categoria: 'ventas', valor: p.valor, metodo: p.metodo === 'nequi' ? 'transferencia' : p.metodo, sede_id: d.sedeId, descripcion: `Venta ${numeroVenta(venta.numero)} (punto de venta)`, origen: 'pos', origen_id: venta.id });
  return { id: venta.id, numero: venta.numero, total: t.total, cambio: c.cambio };
}

/** Anula una venta con motivo: devuelve el inventario y saca el ingreso de la caja. El número no se reutiliza. */
export async function anularVenta(sb: SupabaseClient, negocioId: string, modulos: Set<Modulo>, ventaId: string, motivo: string, userId: string | null) {
  if (!motivo.trim()) throw new Error('Escribe el motivo');
  const { data: v } = await sb.from('pos_ventas').select('*').eq('id', ventaId).eq('negocio_id', negocioId).single();
  if (!v || v.estado !== 'pagada') return;
  await sb.from('pos_ventas').update({ estado: 'anulada', motivo_anulacion: motivo.trim(), anulada_at: new Date().toISOString(), anulada_por: userId }).eq('id', v.id).eq('estado', 'pagada');
  const items = v.items as ItemVenta[];
  const stock = await stockDe(sb, negocioId, items.map((i) => i.producto_id!).filter(Boolean));
  for (const i of items) if (i.producto_id && stock.some((s) => s.producto_id === i.producto_id))
    await mover(sb, negocioId, { producto_id: i.producto_id, sede_id: v.sede_id, tipo: 'entrada', cantidad: Number(i.cantidad), nota: `Anulación ${numeroVenta(v.numero)}: ${motivo}`, origen: 'venta', user_id: userId });
  if (modulos.has('caja')) {
    const { data: movs } = await sb.from('movimientos_caja').select('id, cierre_id, valor, metodo').eq('negocio_id', negocioId).eq('origen', 'pos').eq('origen_id', v.id);
    for (const m of movs ?? []) {
      // Si la caja de ese día ya se cerró, no se toca: se registra la devolución como gasto de hoy
      if (m.cierre_id) await registrarEnCaja(sb, negocioId, true, { tipo: 'gasto', categoria: 'devoluciones', valor: m.valor, metodo: m.metodo, sede_id: v.sede_id, descripcion: `Anulación ${numeroVenta(v.numero)}`, origen: 'pos', origen_id: v.id });
      else await sb.from('movimientos_caja').delete().eq('id', m.id);
    }
  }
}
