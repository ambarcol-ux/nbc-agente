// Alquiler de artículos (vestidos, trajes, equipos): fechas, cuentas y textos. Todo puro, se puede probar solo.
import type { Clausula } from './contratos.ts';

export type ConfigAlquiler = { dias_antes: number; dias_lavanderia: number; multa_dia: number; garantia: number; plantilla_id: string | null };
export const CONFIG_BASE: ConfigAlquiler = { dias_antes: 1, dias_lavanderia: 2, multa_dia: 0, garantia: 0, plantilla_id: null };

export type EstadoAlquiler = 'reservado' | 'entregado' | 'devuelto' | 'cancelado';
export type Pago = { tipo: 'abono' | 'garantia' | 'garantia_devuelta'; valor: number | string };
type Cuentas = { valor: number | string; garantia: number | string; multa: number | string; dano: number | string; estado: string };

const dias = (f: string, d: number) => new Date(Date.parse(f) + d * 864e5).toISOString().slice(0, 10);

/** Fechas en que el artículo no se puede ofrecer: preparación antes de la entrega y lavandería después de la devolución. */
export const bloqueo = (entrega: string, devolucion: string, c: Pick<ConfigAlquiler, 'dias_antes' | 'dias_lavanderia'>) => ({ desde: dias(entrega, -c.dias_antes), hasta: dias(devolucion, c.dias_lavanderia) });

/** Entrega el día antes del evento y devolución el día después: lo usual cuando el cliente solo dice la fecha del evento. */
export const fechasDeEvento = (evento: string) => ({ entrega: dias(evento, -1), devolucion: dias(evento, 1) });

export const diasTarde = (devolucion: string, dia: string) => Math.max(0, Math.round((Date.parse(dia) - Date.parse(devolucion)) / 864e5));

/**
 * Cuentas del alquiler. Lo que se cobra por retraso o daño sale primero de la garantía; lo que no alcance queda como saldo del cliente.
 * porDevolver solo se entrega cuando el artículo ya volvió o el alquiler se canceló.
 */
export function cuentas(a: Cuentas, pagos: Pago[]) {
  const suma = (t: Pago['tipo']) => pagos.filter((p) => p.tipo === t).reduce((s, p) => s + Number(p.valor), 0);
  const abonado = suma('abono'), recibida = suma('garantia'), devuelta = suma('garantia_devuelta');
  const cargos = Number(a.multa) + Number(a.dano), retenida = Math.min(recibida, cargos);
  const cancelado = a.estado === 'cancelado';
  return {
    abonado, recibida, devuelta, cargos, retenida,
    saldo: cancelado ? 0 : Math.max(0, Number(a.valor) + cargos - retenida - abonado),
    faltaGarantia: a.estado === 'reservado' ? Math.max(0, Number(a.garantia) - recibida) : 0,
    enPoder: Math.max(0, recibida - retenida - devuelta),
    porDevolver: a.estado === 'devuelto' || cancelado ? Math.max(0, recibida - retenida - devuelta) : 0,
  };
}

/** Qué ve el equipo en la lista. */
export function situacion(a: { estado: string; entrega: string; devolucion: string }, hoy: string): { texto: string; alerta: boolean } {
  if (a.estado === 'reservado') return a.entrega < hoy ? { texto: 'entrega atrasada', alerta: true } : { texto: a.entrega === hoy ? 'se entrega hoy' : 'reservado', alerta: false };
  if (a.estado === 'entregado') {
    const d = diasTarde(a.devolucion, hoy);
    return d ? { texto: `${d} ${d === 1 ? 'día' : 'días'} de retraso`, alerta: true } : { texto: a.devolucion === hoy ? 'vuelve hoy' : 'entregado', alerta: false };
  }
  return { texto: a.estado, alerta: false };
}

/** Una reserva como la pinta el calendario. Sin alquiler es un apartado hecho a mano en Inventario. */
export type EnCalendario = { desde: string; hasta: string; estado: string; alquiler: { entrega: string; devolucion: string; devuelto_el: string | null } | null };
export type EstadoDia = 'atrasado' | 'entregado' | 'reservado' | 'preparacion';

/** Cómo está un artículo un día por culpa de una reserva. null = esa reserva no lo ocupa. Coincide con lo que bloquea la disponibilidad. */
export function estadoDia(r: EnCalendario, dia: string, hoy: string): EstadoDia | null {
  if (r.estado === 'cancelado' || dia < r.desde) return null;
  const entrega = r.alquiler?.entrega ?? r.desde, fin = r.alquiler ? r.alquiler.devuelto_el ?? r.alquiler.devolucion : r.hasta;
  if (dia < entrega) return 'preparacion';
  if (dia <= fin) return r.estado === 'reservado' ? 'reservado' : 'entregado';
  if (r.estado === 'entregado' && dia <= hoy) return 'atrasado';
  if (r.estado === 'devuelto') return null;
  return dia <= r.hasta || (r.estado === 'lavanderia' && dia <= hoy) ? 'preparacion' : null;
}

/** Los días de un mes AAAA-MM. */
export function diasDelMes(mes: string) {
  const [a, m] = mes.split('-').map(Number), n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`);
}

export const CONTRATO_ALQUILER = `CONTRATO DE ALQUILER N.º {{numero}}

Entre {{negocio}} y {{cliente}}, identificado(a) con documento {{documento}}, celular {{telefono}}, se acuerda el {{fecha}} el alquiler de:

{{detalle}}

Valor del alquiler: {{valor}}.`;

/** Cláusulas base. Cada negocio las debe revisar con su abogado antes de usarlas. */
export function clausulasAlquiler(multaDia: number, pesos: (v: number) => string): Clausula[] {
  return [
    { titulo: 'Entrega y devolución', texto: 'El cliente recibe los artículos en buen estado en la fecha de entrega y los devuelve en la fecha de devolución acordada.' },
    { titulo: 'Retraso', texto: multaDia > 0 ? `Por cada día de retraso en la devolución el cliente paga ${pesos(multaDia)}.` : 'Si hay retraso en la devolución, el cliente avisa de inmediato y se acuerda el valor de los días adicionales.' },
    { titulo: 'Garantía', texto: 'El depósito en garantía no hace parte del precio. Se devuelve después de revisar los artículos, menos los valores por retraso, daño o pérdida que se hayan causado.' },
    { titulo: 'Cuidado', texto: 'El cliente no lava, plancha ni modifica los artículos. Los daños que no salgan con la limpieza normal y las pérdidas corren por su cuenta.' },
    { titulo: 'Datos personales', texto: 'El cliente autoriza el tratamiento de sus datos para cumplir este contrato, conforme a la Ley 1581 de 2012.' },
  ];
}
