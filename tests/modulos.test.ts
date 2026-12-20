import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulosDe, mensualidad, implementacionModulo } from '../lib/modulos.ts';
import { calcularLibres } from '../lib/agenda.ts';
import { disponibles, aplicarMovimiento } from '../lib/inventario.ts';
import { llenar, saldo } from '../lib/contratos.ts';
import { efectivoEsperado, estadoResultados, saldoCuenta, type Movimiento } from '../lib/caja.ts';
import { liquidar, SMLMV } from '../lib/nomina.ts';
import { semaforo } from '../lib/gerencial.ts';
import { buscarCodigo } from '../lib/aliados.ts';
import { leerItems, totalItems } from '../lib/siigo.ts';

test('Crece trae inventario y agenda; los demás se activan aparte', () => {
  assert.deepEqual([...modulosDe('crece', [])].sort(), ['agenda', 'inventario']);
  const r = modulosDe('responde', [{ modulo: 'caja', activo: true }, { modulo: 'personas', activo: false }, { modulo: 'otro', activo: true }]);
  assert.deepEqual([...r], ['caja']);
});

test('mensualidad: plan + módulos no incluidos + sedes adicionales', () => {
  const m = mensualidad('crece', [{ modulo: 'inventario', activo: true }, { modulo: 'caja', activo: true }, { modulo: 'aliados', activo: true, precio_mensual: 40000 }], 3);
  assert.deepEqual(m.lineas.map((l) => [l.clave, l.valor]), [['plan', 300000], ['caja', 75000], ['aliados', 40000], ['sede', 100000]]);
  assert.equal(m.total, 515000);
  assert.equal(implementacionModulo('crece', { modulo: 'agenda', activo: true }), 0);
  assert.equal(implementacionModulo('responde', { modulo: 'agenda', activo: true }), 190000);
});

test('agenda interna: respeta días, horario y citas ocupadas', () => {
  const agenda = { duracion_min: 60, dias: [1], desde: '09:00', hasta: '12:00' }; // lunes de 9 a 12 (hora de Bogotá)
  const lunes = new Date('2027-01-04T05:00:00Z'); // lunes 4 de enero, 00:00 en Bogotá
  const ocupado = [{ start: '2027-01-04T15:00:00Z', end: '2027-01-04T16:00:00Z' }]; // 10:00 a 11:00 Bogotá
  const l = calcularLibres(agenda, ocupado, lunes, 3, lunes.getTime() - 864e5);
  assert.deepEqual(l.slice(0, 2).map((d) => d.toISOString()), ['2027-01-04T14:00:00.000Z', '2027-01-04T16:00:00.000Z']);
  assert.equal(l[2].toISOString(), '2027-01-11T14:00:00.000Z'); // el siguiente lunes
});

test('inventario: disponibles por fechas y movimientos', () => {
  const ex = [{ producto_id: 'p', sede_id: 's1', cantidad: 5, en_mantenimiento: 1 }, { producto_id: 'p', sede_id: 's2', cantidad: 2, en_mantenimiento: 0 }];
  const res = [{ producto_id: 'p', sede_id: 's1', desde: '2027-01-10', hasta: '2027-01-12', cantidad: 2, estado: 'reservado' }, { producto_id: 'p', sede_id: 's1', desde: '2027-01-10', hasta: '2027-01-12', cantidad: 3, estado: 'cancelado' }];
  assert.equal(disponibles('p', 's1', ex, res, '2027-01-11'), 2);
  assert.equal(disponibles('p', 's1', ex, res, '2027-01-13'), 4);
  assert.equal(disponibles('p', null, ex, res, '2027-01-12', '2027-01-15'), 4);
  const t = aplicarMovimiento(ex, { producto_id: 'p', sede_id: 's1', sede_destino_id: 's2', tipo: 'traslado', cantidad: 3 });
  assert.deepEqual(t.map((e) => [e.sede_id, e.cantidad]), [['s1', 2], ['s2', 5]]);
  assert.throws(() => aplicarMovimiento(ex, { producto_id: 'p', sede_id: 's1', tipo: 'salida', cantidad: 5 }));
});

test('contratos: variables y saldo', () => {
  assert.equal(llenar('Hola {{cliente}}, valor {{valor}} {{otro}}', { cliente: 'Ana', valor: '$100' }), 'Hola Ana, valor $100 __________');
  assert.equal(saldo(100000, [{ valor: 30000 }, { valor: '20000' }]), 50000);
  assert.equal(saldo(100000, [{ valor: 130000 }]), 0);
});

test('caja: efectivo esperado, resultados y bancos', () => {
  const movs: Movimiento[] = [
    { tipo: 'ingreso', categoria: 'ventas', valor: 100000, metodo: 'efectivo', fecha: '2027-01-04', sede_id: 's1' },
    { tipo: 'gasto', categoria: 'insumos', valor: 20000, metodo: 'efectivo', fecha: '2027-01-04', sede_id: 's1' },
    { tipo: 'deposito', categoria: 'deposito', valor: 50000, metodo: 'efectivo', fecha: '2027-01-04', sede_id: 's1', cuenta_id: 'c', conciliado: true },
    { tipo: 'ingreso', categoria: 'ventas', valor: 80000, metodo: 'transferencia', fecha: '2027-01-04', cuenta_id: 'c' },
  ];
  assert.equal(efectivoEsperado(movs, '2027-01-04', 's1'), 30000);
  const e = estadoResultados(movs);
  assert.equal(e.totalIngresos, 180000); assert.equal(e.totalGastos, 20000); assert.equal(e.utilidad, 160000);
  assert.equal(saldoCuenta(10000, movs, 'c'), 140000);
  assert.equal(saldoCuenta(10000, movs, 'c', true), 60000);
});

test('nómina: salario mínimo con auxilio y aportes', () => {
  const l = liquidar({ id: 'e', nombre: 'Ana', salario: SMLMV, tipo_contrato: 'indefinido' }, [], 30);
  assert.equal(l.basico, SMLMV);
  assert.ok(l.auxilio > 0);
  assert.equal(l.salud, Math.round(SMLMV * 0.04)); assert.equal(l.solidaridad, 0);
  assert.equal(l.neto, l.devengado - l.deducciones);
  const c = liquidar({ id: 'c', nombre: 'Luis', salario: 3000000, tipo_contrato: 'prestacion' }, [], 30);
  assert.equal(c.salud + c.pension + c.auxilio, 0);
});

test('tablero: semáforo según el ritmo del mes', () => {
  assert.equal(semaforo(500, 1000, 15, 30).estado, 'verde');
  assert.equal(semaforo(420, 1000, 15, 30).estado, 'amarillo');
  assert.equal(semaforo(100, 1000, 15, 30).estado, 'rojo');
  assert.equal(semaforo(100, 0, 15, 30).estado, 'sin_meta');
});

test('aliados: el código debe venir como palabra completa', () => {
  assert.equal(buscarCodigo('Hola, vengo de parte de laura10!', ['LAURA10']), 'LAURA10');
  assert.equal(buscarCodigo('mi código es xlaura10', ['LAURA10']), null);
});

test('Siigo: lectura de ítems y total con IVA', () => {
  const items = leerItems('A1 | Corte | 2 | 10000 | sí\nB2 | Asesoría | 1 | $50.000 | no\nmal');
  assert.equal(items.length, 2);
  assert.equal(items[1].precio, 50000);
  assert.equal(totalItems(items), 23800 + 50000);
});

test('ganancia: ventas menos costo de compras y gastos, sin contar dos veces el pago al proveedor', async () => {
  const { ganancia } = await import('../lib/caja.ts');
  const movs = [
    { tipo: 'ingreso' as const, categoria: 'ventas', valor: 1000000, metodo: 'efectivo', fecha: '2027-01-04' },
    { tipo: 'gasto' as const, categoria: 'arriendo', valor: 200000, metodo: 'transferencia', fecha: '2027-01-04' },
    { tipo: 'gasto' as const, categoria: 'Compras', valor: 300000, metodo: 'transferencia', fecha: '2027-01-04', origen: 'compra' },
  ];
  const compras = [
    { total: 400000, categoria: 'mercancia', estado: 'recibida', proveedor: { nombre: 'Carnes' } },
    { total: 50000, categoria: 'gasto', estado: 'recibida', proveedor: { nombre: 'Aseo' } },
    { total: 999999, categoria: 'mercancia', estado: 'anulada', proveedor: { nombre: 'Carnes' } },
  ];
  const g = ganancia(movs, compras);
  assert.equal(g.totalCosto, 400000);
  assert.equal(g.utilidadBruta, 600000);
  assert.equal(g.totalGastos, 250000);
  assert.equal(g.utilidad, 350000);
  assert.equal(g.margen, 35);
});
