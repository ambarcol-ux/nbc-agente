import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repartoImplementacion, repartoMensualidad, repartoExtras, comisionReferido } from '../lib/finanzas.ts';

test('implementación 60/40 y arranque de Crece para NBC', () => {
  assert.deepEqual(repartoImplementacion('responde'), { tecnologia: 294000, nbc: 196000, fondoPauta: 0 });
  const c = repartoImplementacion('crece'); // 1.890.000: 150.000 NBC, resto 1.740.000 en 60/40
  assert.equal(c.tecnologia, 1044000); assert.equal(c.nbc, 150000 + 696000);
});

test('mensualidad: costos primero, fondo de pauta y 50/50', () => {
  const r = repartoMensualidad('responde', 149000, 10); // resto 94.000, fondo 9.400, mitades 42.300
  assert.deepEqual(r, { tecnologia: 55000 + 42300, nbc: 42300, fondoPauta: 9400 });
  const c = repartoMensualidad('crece', 890000, 0); // 200.000 tec, 335.000 NBC, resto 355.000
  assert.equal(c.tecnologia + c.nbc, 890000); assert.equal(c.nbc, 335000 + 177500);
  for (const p of ['responde', 'vende', 'crece'] as const) { const x = repartoMensualidad(p); assert.ok(Math.abs(x.tecnologia + x.nbc + x.fondoPauta - ({ responde: 149000, vende: 299000, crece: 890000 })[p]) <= 1); }
});

test('extras 50/50 y comisión de referidos', () => {
  assert.deepEqual(repartoExtras(10000), { tecnologia: 5000, nbc: 5000, fondoPauta: 0 });
  assert.deepEqual(comisionReferido({ implementacion: 10000000, mensualidad: 1000000, pct_implementacion: 20, pct_mensualidad: 15 }), { unaVez: 2000000, mensual: 150000 });
});

import { PLANES } from '../lib/planes.ts';
test('los valores por defecto del reparto son los de los planes', () => {
  for (const p of ['responde', 'vende', 'crece'] as const) {
    const i = repartoImplementacion(p), m = repartoMensualidad(p, undefined, 0);
    assert.equal(i.tecnologia + i.nbc, PLANES[p].implementacion);
    assert.ok(Math.abs(m.tecnologia + m.nbc - PLANES[p].mensualidad) <= 1);
  }
});
