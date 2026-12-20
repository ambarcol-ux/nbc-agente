import { test } from 'node:test';
import assert from 'node:assert/strict';
import { festivos, pascua, esDominicalOFestivo } from '../lib/festivos.ts';
import { analizarJornada, distanciaM, evaluarUbicacion, factorHora, recargoDominical, inicioNocturna, jornadaSemanal, repartirAprobado, resumenPeriodo, semanasSobreLimite, tardanza, turnosDe, type Horario } from '../lib/asistencia.ts';
import { cobrar, efectivoTurno, masVendidos, porMetodo, totales } from '../lib/pos.ts';
import { liquidar } from '../lib/nomina.ts';

const bog = (s: string) => Date.parse(`${s}:00-05:00`);
const lunesAViernes = (inicio: string, fin: string): Horario[] => [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, inicio, fin }));

test('festivos de Colombia: Pascua y traslado al lunes', () => {
  assert.equal(pascua(2026).toISOString().slice(0, 10), '2026-04-05');
  assert.equal(pascua(2027).toISOString().slice(0, 10), '2027-03-28');
  const f = festivos(2026);
  for (const d of ['2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25']) assert.ok(f.has(d), d);
  assert.equal(f.size, 18);
  assert.ok(esDominicalOFestivo('2026-12-20')); // domingo
  assert.ok(!esDominicalOFestivo('2026-12-21'));
});

test('parámetros con fecha de vigencia (Ley 2466 y Ley 2101)', () => {
  assert.equal(inicioNocturna('2025-12-24'), 21 * 60);
  assert.equal(inicioNocturna('2025-12-25'), 19 * 60);
  assert.equal(recargoDominical('2026-06-30'), 0.8);
  assert.equal(recargoDominical('2026-12-20'), 0.9);
  assert.equal(recargoDominical('2027-07-01'), 1);
  assert.equal(jornadaSemanal('2026-07-14'), 44);
  assert.equal(jornadaSemanal('2026-07-15'), 42);
  assert.equal(factorHora('hora_extra_nocturna_dominical', '2026-12-20'), 2.65);
  assert.equal(factorHora('hora_extra', '2026-12-20'), 1.25);
});

test('turno que cruza la medianoche', () => {
  const [[a, b]] = turnosDe([{ dia_semana: 2, inicio: '22:00', fin: '06:00' }], [], '2026-12-22');
  assert.equal(a, bog('2026-12-22T22:00'));
  assert.equal(b, bog('2026-12-23T06:00'));
});

test('jornada normal: sin extras ni recargos', () => {
  const a = analizarJornada(bog('2026-12-21T08:00'), bog('2026-12-21T16:00'), lunesAViernes('08:00', '16:00'));
  assert.equal(a.trabajado_min, 480);
  assert.equal(a.programado_min, 480);
  assert.equal(a.extra_total_min, 0);
  assert.equal(a.recargo_nocturno_min, 0);
});

test('extras al final: diurnas hasta las 7 p. m. y nocturnas después', () => {
  const a = analizarJornada(bog('2026-12-21T10:00'), bog('2026-12-21T20:30'), lunesAViernes('10:00', '18:00'));
  assert.equal(a.extra_total_min, 150);
  assert.equal(a.extra_diurna_min, 60);
  assert.equal(a.extra_nocturna_min, 90);
});

test('menos del mínimo no es extra; llegar tarde compensa', () => {
  assert.equal(analizarJornada(bog('2026-12-21T08:00'), bog('2026-12-21T16:10'), lunesAViernes('08:00', '16:00')).extra_total_min, 0);
  const a = analizarJornada(bog('2026-12-21T08:30'), bog('2026-12-21T16:40'), lunesAViernes('08:00', '16:00'), [], { tolerancia: 10 });
  assert.equal(a.tarde_min, 30);
  assert.equal(a.extra_total_min, 0); // trabajó 490 min de 480: 10 min, menos del mínimo
});

test('domingo y festivo: recargo dominical; sin horario no hay extras', () => {
  const h: Horario[] = [{ dia_semana: 0, inicio: '13:00', fin: '21:00' }];
  const a = analizarJornada(bog('2026-12-20T13:00'), bog('2026-12-20T22:00'), h);
  assert.equal(a.dominical_min, 480);
  assert.equal(a.recargo_nocturno_min, 120); // 19:00 a 21:00 ordinario nocturno
  assert.equal(a.extra_nocturna_dom_min, 60);
  assert.equal(analizarJornada(bog('2026-12-21T08:00'), bog('2026-12-21T20:00'), []).extra_total_min, 0);
  // Día de descanso trabajado: todo es extra
  assert.equal(analizarJornada(bog('2026-12-26T08:00'), bog('2026-12-26T12:00'), lunesAViernes('08:00', '16:00')).extra_total_min, 240);
});

test('cambio puntual reemplaza el horario del día', () => {
  const a = analizarJornada(bog('2026-12-21T08:00'), bog('2026-12-21T12:00'), lunesAViernes('08:00', '16:00'), [{ fecha: '2026-12-21', inicio: '08:00', fin: '12:00' }]);
  assert.equal(a.programado_min, 240);
  assert.equal(a.extra_total_min, 0);
});

test('tardanza con tolerancia', () => {
  const h = lunesAViernes('08:00', '16:00');
  assert.equal(tardanza(bog('2026-12-21T08:09'), h, [], 10), 0);
  assert.equal(tardanza(bog('2026-12-21T08:25'), h, [], 10), 25);
});

test('reparto de lo aprobado en parte', () => {
  const r = repartirAprobado({ extra_diurna_min: 60, extra_nocturna_min: 90, extra_diurna_dom_min: 0, extra_nocturna_dom_min: 0 }, 100);
  assert.equal(r.extra_diurna_min + r.extra_nocturna_min, 100);
  assert.equal(r.extra_diurna_min, 40);
});

test('ubicación: dentro, al borde, lejos, impreciso y sin GPS', () => {
  const sede = { lat: 4.1498, lng: -73.6353, radio_m: 80 };
  assert.ok(Math.abs(distanciaM(4.1498, -73.6353, 4.1507, -73.6353) - 100) <= 1);
  assert.equal(evaluarUbicacion(sede, { lat: 4.1499, lng: -73.6353, precision: 10 }, { exigir: true }).estado, 'ok');
  assert.equal(evaluarUbicacion(sede, { lat: 4.1506, lng: -73.6353, precision: 30 }, { exigir: true }).estado, 'revisar');
  assert.equal(evaluarUbicacion(sede, { lat: 4.16, lng: -73.6353, precision: 10 }, { exigir: true }).estado, 'rechazo');
  assert.equal(evaluarUbicacion(sede, { lat: 4.1498, lng: -73.6353, precision: 300 }, { exigir: true }).estado, 'rechazo');
  assert.equal(evaluarUbicacion(sede, null, { exigir: true }).estado, 'rechazo');
  assert.equal(evaluarUbicacion(sede, null, { exigir: false }).estado, 'revisar');
  assert.equal(evaluarUbicacion({ lat: null, lng: null, radio_m: 100 }, null, { exigir: true }).estado, 'ok');
});

test('resumen del periodo y semanas sobre el límite', () => {
  const h = lunesAViernes('08:00', '16:00').map((x) => ({ ...x, empleado_id: 'e1' }));
  const js = [{ empleado_id: 'e1', entrada: '2026-12-21T13:00:00Z', salida: '2026-12-21T21:00:00Z', trabajado_min: 480, tarde_min: 0 }];
  const r = resumenPeriodo({ id: 'e1' }, js, [{ empleado_id: 'e1', detectadas_min: 60, aprobadas_min: 30, estado: 'parcial' }], h, [], '2026-12-21', '2026-12-22', '2026-12-23');
  assert.equal(r.programado_h, 16);
  assert.equal(r.trabajado_h, 8);
  assert.equal(r.ausencias, 1);
  assert.equal(r.extra_aprobada_h, 0.5);
  const larga = [0, 1, 2, 3, 4, 5].map((d) => ({ empleado_id: 'e1', entrada: `2026-12-${21 + d}T13:00:00Z`, salida: `2026-12-${21 + d}T21:00:00Z` }));
  assert.deepEqual(semanasSobreLimite(larga, 'e1'), [{ lunes: '2026-12-21', horas: 48, limite: 42 }]);
});

test('nómina paga las extras nocturnas dominicales con el recargo de la fecha', () => {
  const e = { id: 'e1', nombre: 'Ana', salario: 1800000, tipo_contrato: 'indefinido' };
  const l = liquidar(e, [{ empleado_id: 'e1', tipo: 'hora_extra_nocturna_dominical', desde: '2026-12-20', horas: 2 }], 30);
  assert.equal(l.extras, Math.round(2 * (1800000 / 180) * 2.65));
});

test('POS: totales con descuento y pago en efectivo con devuelta', () => {
  const items = [{ producto_id: 'a', nombre: 'Jugo', precio: 6500, cantidad: 2 }, { producto_id: 'b', nombre: 'Plato', precio: 42000, cantidad: 1 }];
  assert.deepEqual(totales(items), { subtotal: 55000, descuento: 0, total: 55000 });
  assert.deepEqual(totales(items, { pct: 10 }), { subtotal: 55000, descuento: 5500, total: 49500 });
  assert.equal(totales(items, { valor: 99999 }).total, 0);
  const c = cobrar(55000, [{ metodo: 'efectivo', valor: 100000 }]);
  assert.equal(c.cambio, 45000);
  assert.deepEqual(c.aplicado, [{ metodo: 'efectivo', valor: 55000 }]);
});

test('POS: pago mixto y errores', () => {
  const c = cobrar(55000, [{ metodo: 'tarjeta', valor: 40000 }, { metodo: 'efectivo', valor: 20000 }]);
  assert.equal(c.cambio, 5000);
  assert.deepEqual(c.aplicado, [{ metodo: 'tarjeta', valor: 40000 }, { metodo: 'efectivo', valor: 15000 }]);
  assert.throws(() => cobrar(55000, [{ metodo: 'efectivo', valor: 50000 }]), /Faltan/);
  assert.throws(() => cobrar(55000, [{ metodo: 'tarjeta', valor: 60000 }]), /no pueden pasar/);
  assert.deepEqual(cobrar(55000, [{ metodo: 'nequi', valor: 55000 }]).aplicado, [{ metodo: 'nequi', valor: 55000 }]);
});

test('POS: cuadre del turno sin ventas anuladas', () => {
  const v = [
    { estado: 'pagada', total: 55000, aplicado: [{ metodo: 'efectivo', valor: 55000 }], items: [{ producto_id: 'a', nombre: 'Jugo', precio: 5500, cantidad: 10 }] },
    { estado: 'pagada', total: 30000, aplicado: [{ metodo: 'tarjeta', valor: 30000 }], items: [{ producto_id: 'b', nombre: 'Plato', precio: 30000, cantidad: 1 }] },
    { estado: 'anulada', total: 9000, aplicado: [{ metodo: 'efectivo', valor: 9000 }], items: [{ producto_id: 'c', nombre: 'Postre', precio: 9000, cantidad: 1 }] },
  ];
  assert.deepEqual(porMetodo(v), { efectivo: 55000, tarjeta: 30000 });
  assert.equal(efectivoTurno(100000, v), 155000);
  assert.equal(masVendidos(v)[0].nombre, 'Jugo');
});
