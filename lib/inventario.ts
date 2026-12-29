// Inventario y disponibilidad: existencias por sede menos lo que está en mantenimiento y lo reservado en esas fechas.
import type { SupabaseClient } from '@supabase/supabase-js';

export type Existencia = { producto_id: string; sede_id: string; cantidad: number; en_mantenimiento: number };
export type Reserva = { producto_id: string; sede_id: string; desde: string; hasta: string; cantidad: number; estado: string };

const OCUPAN = ['reservado', 'entregado', 'lavanderia'];
const COLUMNAS = 'producto_id, sede_id, desde, hasta, cantidad, estado';

/** Lo que ya debía volver y no ha vuelto sigue ocupado hasta hoy. */
export const extender = <T extends Reserva>(r: T[], hoy: string): T[] => r.map((x) => (x.estado !== 'reservado' && x.hasta < hoy ? { ...x, hasta: hoy } : x));

/** Reservas que ocupan artículos desde una fecha, incluidas las que están atrasadas en volver. */
export async function reservasVigentes(sb: SupabaseClient, negocioId: string, desde: string, productos?: string[]) {
  const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10), min = desde < hoy ? desde : hoy;
  const lista = () => { const q = sb.from('reservas_articulo').select(COLUMNAS).eq('negocio_id', negocioId); return productos ? q.in('producto_id', productos) : q; };
  const [a, b] = await Promise.all([lista().in('estado', OCUPAN).gte('hasta', min).limit(5000), lista().in('estado', ['entregado', 'lavanderia']).lt('hasta', min).limit(1000)]);
  if (a.error || b.error) throw new Error('No se pudo leer la disponibilidad');
  return extender([...(a.data ?? []), ...(b.data ?? [])] as Reserva[], hoy);
}

/** Cruza dos rangos de fechas AAAA-MM-DD (ambos extremos incluidos). */
export const cruzan = (a1: string, a2: string, b1: string, b2: string) => a1 <= b2 && b1 <= a2;

/** Unidades libres de un producto en una sede entre dos fechas. Pura: se puede probar sola. */
export function disponibles(productoId: string, sedeId: string | null, existencias: Existencia[], reservas: Reserva[], desde: string, hasta = desde) {
  const ex = existencias.filter((e) => e.producto_id === productoId && (!sedeId || e.sede_id === sedeId));
  const total = ex.reduce((s, e) => s + Number(e.cantidad) - Number(e.en_mantenimiento), 0);
  const ocupado = reservas.filter((r) => r.producto_id === productoId && (!sedeId || r.sede_id === sedeId)
    && OCUPAN.includes(r.estado) && cruzan(r.desde, r.hasta, desde, hasta)).reduce((s, r) => s + Number(r.cantidad), 0);
  return Math.max(0, total - ocupado);
}

/** Aplica un movimiento a las existencias. Devuelve los cambios por sede (para guardar). */
export function aplicarMovimiento(ex: Existencia[], m: { producto_id: string; sede_id: string; sede_destino_id?: string | null; tipo: string; cantidad: number }) {
  const de = (sede: string) => ex.find((e) => e.producto_id === m.producto_id && e.sede_id === sede) ?? { producto_id: m.producto_id, sede_id: sede, cantidad: 0, en_mantenimiento: 0 };
  const o = { ...de(m.sede_id) }, q = Number(m.cantidad);
  const libres = Number(o.cantidad) - Number(o.en_mantenimiento);
  const out: Existencia[] = [o];
  switch (m.tipo) {
    case 'entrada': o.cantidad = Number(o.cantidad) + q; break;
    case 'ajuste': o.cantidad = q; break; // conteo físico: la cantidad queda igual a lo contado
    case 'salida': if (q > libres) throw new Error('No hay suficientes unidades libres en esa sede'); o.cantidad = Number(o.cantidad) - q; break;
    case 'a_mantenimiento': if (q > libres) throw new Error('No hay tantas unidades libres para enviar a mantenimiento'); o.en_mantenimiento = Number(o.en_mantenimiento) + q; break;
    case 'de_mantenimiento': o.en_mantenimiento = Math.max(0, Number(o.en_mantenimiento) - q); break;
    case 'traslado': {
      if (!m.sede_destino_id || m.sede_destino_id === m.sede_id) throw new Error('Elige otra sede de destino');
      if (q > libres) throw new Error('No hay suficientes unidades libres para trasladar');
      o.cantidad = Number(o.cantidad) - q;
      const d = { ...de(m.sede_destino_id) }; d.cantidad = Number(d.cantidad) + q; out.push(d); break;
    }
    default: throw new Error('Movimiento no válido');
  }
  return out;
}

/** Registra un movimiento y actualiza las existencias. */
export async function mover(sb: SupabaseClient, negocioId: string, m: { producto_id: string; sede_id: string; sede_destino_id?: string | null; tipo: string; cantidad: number; nota?: string | null; origen?: string; user_id?: string | null }) {
  const { data: ex } = await sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', negocioId).eq('producto_id', m.producto_id);
  const cambios = aplicarMovimiento((ex ?? []) as Existencia[], m);
  for (const c of cambios) {
    const ya = (ex ?? []).some((e) => e.sede_id === c.sede_id);
    if (ya) await sb.from('existencias').update({ cantidad: c.cantidad, en_mantenimiento: c.en_mantenimiento }).eq('producto_id', c.producto_id).eq('sede_id', c.sede_id);
    else await sb.from('existencias').insert({ ...c, negocio_id: negocioId });
  }
  await sb.from('movimientos_inventario').insert({ negocio_id: negocioId, producto_id: m.producto_id, sede_id: m.sede_id, sede_destino_id: m.sede_destino_id ?? null, tipo: m.tipo, cantidad: m.cantidad, nota: m.nota ?? null, origen: m.origen ?? 'manual', user_id: m.user_id ?? null });
}

/** Texto del inventario para la IA: qué hay, a qué precio y cuántas unidades libres hoy. */
export async function textoInventario(sb: SupabaseClient, negocioId: string) {
  const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const [{ data: p }, { data: ex }, res] = await Promise.all([
    sb.from('productos').select('id, nombre, categoria, modo, precio, descripcion, talla, color').eq('negocio_id', negocioId).eq('activo', true).eq('publico', true).order('nombre').limit(150),
    sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', negocioId),
    reservasVigentes(sb, negocioId, hoy),
  ]);
  if (!p?.length) return '';
  return p.map((x) => {
    const libres = x.modo === 'servicio' ? null : disponibles(x.id, null, (ex ?? []) as Existencia[], res, hoy);
    // En alquiler importa la fecha del cliente, no solo hoy: se dicen los días en que no queda ninguna unidad
    const ocupado = x.modo !== 'alquiler' ? [] : res.filter((r) => r.producto_id === x.id && disponibles(x.id, null, (ex ?? []) as Existencia[], res, r.desde, r.hasta) === 0).map((r) => `${r.desde} a ${r.hasta}`);
    return `- ${x.nombre}${x.categoria ? ` (${x.categoria})` : ''}${x.talla ? ` · talla ${x.talla}` : ''}${x.color ? ` · ${x.color}` : ''}: $${Number(x.precio).toLocaleString('es-CO')}${x.modo === 'alquiler' ? ' por alquiler' : ''}${libres === null ? '' : libres > 0 ? ` · ${libres} disponibles hoy` : ' · AGOTADO hoy'}${ocupado.length ? ` · ocupado del ${[...new Set(ocupado)].slice(0, 8).join(', ')}` : ''}${x.descripcion ? ` · ${x.descripcion.slice(0, 120)}` : ''}`;
  }).join('\n');
}
