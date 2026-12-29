import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repartoImplementacion, repartoMensualidad, repartoExtras, comisionReferido, repartoModulo } from '../lib/finanzas.ts';
import { PLANES } from '../lib/planes.ts';

test('implementación 60/40', () => {
  assert.deepEqual(repartoImplementacion('responde'), { tecnologia: 294000, nbc: 196000, fondoPauta: 0 });
  assert.deepEqual(repartoImplementacion('crece'), { tecnologia: 600000, nbc: 400000, fondoPauta: 0 });
});

test('mensualidad: costos primero, fondo de pauta y 50/50', () => {
  const r = repartoMensualidad('responde', 150000, 10); // costo 75.000, resto 75.000, fondo 7.500, mitades 33.750
  assert.deepEqual(r, { tecnologia: 75000 + 33750, nbc: 33750, fondoPauta: 7500 });
  const c = repartoMensualidad('crece', 300000, 0); // costo 111.000, resto 189.000
  assert.deepEqual(c, { tecnologia: 111000 + 94500, nbc: 94500, fondoPauta: 0 });
});

test('módulos: el reparto suma el valor cobrado', () => {
  const m = repartoModulo('caja', 75000, 10);
  assert.ok(Math.abs(m.tecnologia + m.nbc + m.fondoPauta - 75000) <= 1);
});

test('extras 50/50 y comisión de referidos', () => {
  assert.deepEqual(repartoExtras(10000), { tecnologia: 5000, nbc: 5000, fondoPauta: 0 });
  assert.deepEqual(comisionReferido({ implementacion: 10000000, mensualidad: 1000000, pct_implementacion: 20, pct_mensualidad: 15 }), { unaVez: 2000000, mensual: 150000 });
});

test('los valores por defecto del reparto son los de los planes', () => {
  for (const p of ['responde', 'crece', 'modulos'] as const) {
    const i = repartoImplementacion(p), m = repartoMensualidad(p, undefined, 0);
    assert.equal(i.tecnologia + i.nbc, PLANES[p].implementacion);
    assert.ok(Math.abs(m.tecnologia + m.nbc - PLANES[p].mensualidad) <= 1);
  }
});
