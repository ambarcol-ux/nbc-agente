import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartera, cuadricula, elegirRegla, leerHitos, leerLotes, liberado, planCuotas, poligonoValido, sumarMeses, textoPlan, ultimoCorte, valorComision, type Regla } from '../lib/lotes.ts';

const base = { precio: 50_000_000, separacion: 1_000_000, inicial: 15_000_000, cuotas: 36, interesPct: 0, hoy: '2027-01-10', fechaInicial: '2027-02-10', primeraCuota: '2027-03-31' };
const suma = (p: { valor: number }[]) => p.reduce((s, c) => s + c.valor, 0);

test('plan sin interés: cuadra al peso y respeta fin de mes', () => {
  const p = planCuotas(base);
  assert.equal(suma(p), 50_000_000);
  assert.deepEqual(p.slice(0, 3).map((c) => [c.tipo, c.vence, c.valor]), [['separacion', '2027-01-10', 1_000_000], ['inicial', '2027-02-10', 14_000_000], ['cuota', '2027-03-31', 972222]]);
  assert.equal(p[3].vence, '2027-04-30'); assert.equal(p.length, 38);
  assert.equal(sumarMeses('2028-01-31', 1), '2028-02-29');
  assert.equal(sumarMeses('2026-11-30', 3), '2027-02-28');
});

test('plan con interés: cuota fija y saldo en cero', () => {
  const q = planCuotas({ ...base, interesPct: 1 }).filter((c) => c.tipo === 'cuota');
  assert.equal(q[0].valor, 1162501); // 35 millones a 36 meses al 1 %
  let saldo = 35_000_000; for (const c of q) saldo = saldo * 1.01 - c.valor;
  assert.ok(Math.abs(saldo) < 1);
  assert.ok(Math.abs(q[35].valor - q[0].valor) < 50);
});

test('plan de contado y datos inválidos', () => {
  const p = planCuotas({ ...base, cuotas: 0, inicial: 0 });
  assert.deepEqual(p.map((c) => c.valor), [1_000_000, 49_000_000]);
  assert.throws(() => planCuotas({ ...base, inicial: 60_000_000 }));
  assert.throws(() => planCuotas({ ...base, cuotas: 1.5 }));
  assert.throws(() => planCuotas({ ...base, primeraCuota: '2027-01-15' }));
  assert.match(textoPlan(planCuotas(base)), /36 cuotas mensuales de \$972\.222 desde el 2027-03-31/);
});

test('cartera: lo pagado cubre primero lo más viejo', () => {
  const c = cartera(planCuotas(base), 15_500_000, '2027-05-05');
  assert.deepEqual(c.cuotas.slice(0, 4).map((x) => x.estado), ['pagada', 'pagada', 'vencida', 'vencida']);
  assert.equal(c.mora, 972222 * 2 - 500_000);
  assert.equal(c.diasMora, 35); assert.equal(c.saldo, 34_500_000);
  assert.equal(cartera(planCuotas(base), 0, '2027-01-10').mora, 0); // vence hoy: todavía no hay mora
});

test('comisión: gana la regla más específica', () => {
  const r = (aliado_id: string | null, proyecto_id: string | null, valor: number): Regla => ({ aliado_id, proyecto_id, valor, tipo: 'pct', liberacion: { tipo: 'firma' } });
  const reglas = [r(null, null, 1), r(null, 'p', 2), r('a', null, 3), r('a', 'p', 4)];
  assert.equal(elegirRegla(reglas, 'a', 'p', 9).valor, 4);
  assert.equal(elegirRegla(reglas, 'a', 'x', 9).valor, 3);
  assert.equal(elegirRegla(reglas, 'b', 'p', 9).valor, 2);
  assert.equal(elegirRegla(reglas, 'b', 'x', 9).valor, 1);
  assert.equal(elegirRegla([], 'b', 'x', 9).valor, 9);
  assert.equal(valorComision({ tipo: 'pct', valor: 3.5 }, 50_000_000), 1_750_000);
  assert.equal(valorComision({ tipo: 'fijo', valor: 800_000 }, 50_000_000), 800_000);
});

test('comisión: se libera según pagos, hitos o firma', () => {
  assert.equal(liberado(1_000_000, { tipo: 'proporcional' }, 15, 50, false), 300_000);
  assert.equal(liberado(1_000_000, { tipo: 'proporcional' }, 80, 50, false), 1_000_000);
  const h = { tipo: 'hitos' as const, hitos: leerHitos('100:100, 30:50') };
  assert.equal(liberado(1_000_000, h, 29.9, 100, true), 0);
  assert.equal(liberado(1_000_000, h, 30, 100, false), 500_000);
  assert.equal(liberado(1_000_000, h, 100, 100, false), 1_000_000);
  assert.equal(liberado(1_000_000, { tipo: 'firma' }, 0, 100, true), 1_000_000);
  assert.throws(() => leerHitos('30:50')); assert.throws(() => leerHitos('30:80, 50:20, 100:100')); assert.throws(() => leerHitos('hola'));
});

test('cortes de liquidación', () => {
  assert.equal(ultimoCorte('mensual', '2027-03-01'), '2027-02-28');
  assert.equal(ultimoCorte('quincenal', '2027-03-15'), '2027-02-28');
  assert.equal(ultimoCorte('quincenal', '2027-03-16'), '2027-03-15');
});

test('carga de lotes: rangos, decimales y errores', () => {
  const l = leerLotes('a | 1-3 | 120 | 45.000.000\nB\t7\t150,5\t$58.000.000');
  assert.equal(l.length, 4);
  assert.deepEqual(l[3], { manzana: 'B', numero: '7', area: 150.5, precio: 58_000_000 });
  assert.throws(() => leerLotes('A | 1 | 120'), /línea 1/);
  assert.throws(() => leerLotes('A | 1-3 | 120 | 1000\nA | 2 | 120 | 1000'), /repetido/);
  assert.throws(() => leerLotes('A | 1-900 | 120 | 1000'), /500/);
  assert.throws(() => leerLotes('A | 5-2 | 120 | 1000'), /rango/);
});

test('plano: polígonos válidos y cuadrícula sin salirse', () => {
  assert.ok(poligonoValido([[0, 0], [10, 0], [10, 10]]));
  assert.ok(!poligonoValido([[0, 0], [10, 0]])); assert.ok(!poligonoValido([[0, 0], [101, 0], [1, 1]])); assert.ok(!poligonoValido('x'));
  const q = cuadricula(Array.from({ length: 30 }, (_, i) => ({ id: String(i), manzana: i < 15 ? 'A' : 'B' })));
  assert.equal(q.filas, 4); assert.equal(q.poligonos.size, 30);
  assert.ok([...q.poligonos.values()].every(poligonoValido));
});
