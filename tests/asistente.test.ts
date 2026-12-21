import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSULTAS, correrConsulta, type DatosJefe } from '../lib/asistente-consultas.ts';
import { cartera, planCuotas } from '../lib/lotes.ts';
import type { Lote, VentaLote } from '../lib/lotes-servidor.ts';

const hoy = '2027-04-20';
const lote = (id: string, estado: Lote['estado'], precio: number, proyecto_id = 'p1') => ({ id, proyecto_id, manzana: 'A', numero: id, etiqueta: `A-${id}`, area: 120, precio, estado }) as Lote;
// Plan: separación 1M (10 ene), inicial 9M (10 feb), 4 cuotas de 10M desde el 10 de marzo
const plan = planCuotas({ precio: 50_000_000, separacion: 1_000_000, inicial: 10_000_000, cuotas: 4, interesPct: 0, hoy: '2027-01-10', fechaInicial: '2027-02-10', primeraCuota: '2027-03-10' });
const venta = (n: number, cliente: string, estado: VentaLote['estado'], pagado: number, created_at: string) => ({
  id: `v${n}`, numero: n, lote_id: String(n), lote: `A-${n}`, proyecto_id: 'p1', proyecto: 'El Mirador', contacto_id: `c${n}`, contrato_id: `k${n}`, cliente, precio: 50_000_000, descuento: 0, estado, separada_hasta: null, motivo_anulacion: null, created_at, firmada: true,
  cartera: cartera(plan as never, pagado, hoy), comisiones: [{ id: `m${n}`, aliado_id: 'a1', valor: 2_500_000, detalle: '', liberacion: { tipo: 'proporcional' }, liberado: 1_000_000, liquidado: 0, pagado: 400_000, porLiquidar: 600_000 }],
}) as unknown as VentaLote;
const d: DatosJefe = {
  hoy, proyectos: [{ id: 'p1', nombre: 'El Mirador' }, { id: 'p2', nombre: 'Ríos' }],
  lotes: [lote('1', 'vendido', 50e6), lote('2', 'separado', 50e6), lote('3', 'disponible', 60e6), lote('4', 'disponible', 40e6), lote('5', 'disponible', 30e6, 'p2')],
  ventas: [venta(1, 'Rosa Elena Díaz', 'activa', 20_000_000, '2027-04-01T03:00:00Z'), venta(2, 'Óscar Beltrán', 'separada', 50_000_000, '2027-04-15T15:00:00Z'), venta(3, 'Ana Ruiz', 'anulada', 0, '2027-04-02T15:00:00Z')],
  abonos: [{ contrato_id: 'k1', valor: 10e6, fecha: '2027-03-11', metodo: 'efectivo' }, { contrato_id: 'k1', valor: 5e6, fecha: '2027-04-02', metodo: 'transferencia' }, { contrato_id: 'otro', valor: 99e6, fecha: '2027-04-02', metodo: 'efectivo' }],
  vendedores: [{ id: 'a1', nombre: 'Paula Moreno' }], telefonos: new Map([['c1', '573001112233']]), interesados: [],
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = (n: string, e = {}) => correrConsulta(d, n, e) as any;

test('disponibles: cuenta, suma y filtra por proyecto sin importar tildes', () => {
  assert.equal(q('buscar_lotes', { estado: 'disponible' }).total, 3);
  assert.equal(q('buscar_lotes', { estado: 'disponible', proyecto: 'rios' }).valor_total, '$30.000.000');
  assert.equal(q('buscar_lotes', { lote: 'lote a3', estado: 'todos' }).lista[0].lote, 'A-3');
  assert.equal(q('buscar_lotes', { estado: 'disponible', orden: 'precio_menor' }).lista[0].lote, 'A-5');
});

test('ventas: separa vendido de separado, sin anuladas, y usa la fecha de Colombia', () => {
  assert.deepEqual(q('ventas', { estado: 'vendidas' }).lista.map((v: { cliente: string }) => v.cliente), ['Rosa Elena Díaz']);
  assert.equal(q('ventas').total, 2);
  assert.equal(q('ventas', { desde: '2027-04-01' }).total, 1); // la de Rosa fue el 31 de marzo a las 10 p. m.
  assert.throws(() => q('ventas', { desde: 'ayer' }));
});

test('cuotas sin pagar: solo lo vencido, con días y teléfono', () => {
  const r = q('cuotas_sin_pagar', { cuales: 'vencidas' });
  assert.equal(r.clientes, 1); assert.equal(r.valor_total, '$10.000.000');
  assert.equal(r.lista[0].primera_vence, '2027-04-10'); assert.equal(r.lista[0].dias_de_mora, 10);
  assert.equal(r.lista[0].telefono, '573001112233'); assert.equal(r.lista[0].ultimo_pago, '2027-04-02');
  assert.equal(q('cuotas_sin_pagar', { cuales: 'por_vencer', hasta: '2027-05-31' }).valor_total, '$10.000.000');
});

test('pagos del mes: no mezcla abonos de otros contratos', () => {
  assert.equal(q('pagos_recibidos', { desde: '2027-04-01', hasta: hoy }).valor_total, '$5.000.000');
  assert.equal(q('resumen').recaudado_este_mes, '$5.000.000');
  assert.equal(q('resumen').clientes_en_mora, 1);
});

test('comisiones y detalle de venta', () => {
  assert.equal(q('comisiones').se_debe_hoy, '$1.800.000');
  assert.equal(q('comisiones').lista[0].lotes_vendidos, 1);
  assert.equal(q('detalle_venta', { cliente: 'diaz' }).en_mora, '$10.000.000');
  assert.ok(q('detalle_venta', {}).error); assert.equal(q('detalle_venta', { cliente: 'nadie' }).total, 0);
  assert.throws(() => correrConsulta(d, 'borrar', {}));
  assert.ok(CONSULTAS.every((c) => c.description.length > 20));
});
