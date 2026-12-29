// Alquiler en el servidor: une inventario, CRM, contratos, abonos y caja con lo propio del módulo.
import type { SupabaseClient } from '@supabase/supabase-js';
import { CONFIG_BASE, cuentas, type ConfigAlquiler, type Pago } from './alquiler';
import { registrarEnCaja } from './caja';
import { historial } from './contratos';
import type { Modulo } from './modulos';
import { pesos } from './planes';

type SB = SupabaseClient;
export const METODOS = ['efectivo', 'transferencia', 'tarjeta', 'otro'];

export async function configAlquiler(sb: SB, negocioId: string): Promise<ConfigAlquiler> {
  const { data } = await sb.from('alquiler_config').select('*').eq('negocio_id', negocioId).maybeSingle();
  const c = { ...CONFIG_BASE, ...(data ?? {}) };
  return { ...c, multa_dia: Number(c.multa_dia), garantia: Number(c.garantia) };
}

type Alq = { id: string; numero: number; sede_id: string; contrato_id: string | null; cliente_nombre: string; valor: number; garantia: number; multa: number; dano: number; estado: string };

/** Registra un abono, la garantía o su devolución. Es la única puerta para mover dinero de un alquiler (también la usa Contratos). */
export async function registrarPagoAlquiler(sb: SB, negocioId: string, modulos: Set<Modulo>, alquilerId: string, m: { tipo: Pago['tipo']; valor: number; metodo: string; nota?: string | null }) {
  const [{ data: a }, { data: pagos }] = await Promise.all([
    sb.from('alquileres').select('id, numero, sede_id, contrato_id, cliente_nombre, valor, garantia, multa, dano, estado').eq('id', alquilerId).eq('negocio_id', negocioId).maybeSingle(),
    sb.from('alquiler_pagos').select('tipo, valor').eq('alquiler_id', alquilerId),
  ]);
  if (!a) throw new Error('No encontramos ese alquiler');
  const al = a as Alq, k = cuentas(al, (pagos ?? []) as Pago[]);
  if (!Number.isFinite(m.valor) || m.valor <= 0) throw new Error('Escribe un valor mayor que cero');
  const tope = { abono: k.saldo, garantia: k.faltaGarantia, garantia_devuelta: k.porDevolver }[m.tipo];
  if (m.valor > tope) throw new Error(tope > 0 ? `El valor máximo es ${pesos(tope)}` : { abono: 'Este alquiler no tiene saldo pendiente', garantia: 'La garantía ya está completa', garantia_devuelta: 'No hay garantía por devolver todavía' }[m.tipo]);
  const metodo = METODOS.includes(m.metodo) ? m.metodo : 'otro';
  const { data: p, error } = await sb.from('alquiler_pagos').insert({ negocio_id: negocioId, alquiler_id: al.id, tipo: m.tipo, valor: m.valor, metodo, nota: m.nota ?? null }).select('id').single();
  if (error || !p) { console.error('[alquiler] pago', error); throw new Error('No se pudo registrar el pago'); }
  // El contrato muestra los abonos: se copian ahí para que el documento que ve el cliente tenga el mismo saldo
  if (m.tipo === 'abono' && al.contrato_id && modulos.has('contratos')) {
    await sb.from('abonos').insert({ negocio_id: negocioId, contrato_id: al.contrato_id, valor: m.valor, metodo, nota: m.nota ?? null });
    await historial(sb, negocioId, al.contrato_id, 'Abono', `${pesos(m.valor)} en ${metodo}`);
  }
  await registrarEnCaja(sb, negocioId, modulos.has('caja'), {
    tipo: m.tipo === 'garantia_devuelta' ? 'gasto' : 'ingreso', categoria: m.tipo === 'abono' ? 'Alquileres' : 'Garantías', valor: m.valor, metodo, sede_id: al.sede_id,
    descripcion: `${{ abono: 'Abono', garantia: 'Garantía', garantia_devuelta: 'Devolución de garantía' }[m.tipo]} alquiler ${al.numero} · ${al.cliente_nombre}`, origen: 'alquiler', origen_id: p.id,
  });
}

/** Lo que se descuenta de la garantía deja de ser plata del cliente y pasa a ser ingreso. No mueve efectivo. */
export async function retenerGarantia(sb: SB, negocioId: string, modulos: Set<Modulo>, a: { id: string; numero: number; sede_id: string; cliente_nombre: string }, valor: number) {
  if (valor <= 0) return;
  const comun = { valor, metodo: 'otro', sede_id: a.sede_id, origen: 'alquiler', origen_id: a.id };
  await registrarEnCaja(sb, negocioId, modulos.has('caja'), { ...comun, tipo: 'gasto', categoria: 'Garantías', descripcion: `Garantía descontada, alquiler ${a.numero} · ${a.cliente_nombre}` });
  await registrarEnCaja(sb, negocioId, modulos.has('caja'), { ...comun, tipo: 'ingreso', categoria: 'Retrasos y daños', descripcion: `Retraso o daño, alquiler ${a.numero} · ${a.cliente_nombre}` });
}
