import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisadoHoy, avisoQueToca, CONFIG_BASE, horarioDeCobro, telefonoWa, unaLinea } from '../lib/cobranza.ts';
import { mensualidad, MODULOS_CATALOGO } from '../lib/modulos.ts';

const base = { vence: '2027-01-20', estado: 'pendiente', aviso_previo_at: null, aviso_vencido_at: null, avisos_vencido: 0 };

test('un aviso antes de vencer, dentro de los días configurados', () => {
  assert.equal(avisoQueToca(base, CONFIG_BASE, '2027-01-16'), null);
  assert.equal(avisoQueToca(base, CONFIG_BASE, '2027-01-17'), 'previo');
  assert.equal(avisoQueToca(base, CONFIG_BASE, '2027-01-20'), 'previo');
  assert.equal(avisoQueToca({ ...base, aviso_previo_at: '2027-01-17T13:30:00Z' }, CONFIG_BASE, '2027-01-19'), null);
});

test('vencido: se repite cada 7 días y para en el máximo o al pagar', () => {
  assert.equal(avisoQueToca(base, CONFIG_BASE, '2027-01-21'), 'vencido');
  const uno = { ...base, aviso_vencido_at: '2027-01-21T13:30:00Z', avisos_vencido: 1 };
  assert.equal(avisoQueToca(uno, CONFIG_BASE, '2027-01-27'), null);
  assert.equal(avisoQueToca(uno, CONFIG_BASE, '2027-01-28'), 'vencido');
  assert.equal(avisoQueToca({ ...uno, avisos_vencido: 4 }, CONFIG_BASE, '2027-03-01'), null);
  assert.equal(avisoQueToca({ ...base, estado: 'pagado' }, CONFIG_BASE, '2027-01-21'), null);
  assert.equal(avisadoHoy(uno, '2027-01-21'), true);
  assert.equal(avisadoHoy(uno, '2027-01-22'), false);
});

test('solo en el horario de la Ley 2300', () => {
  const b = (t: string) => horarioDeCobro(Date.parse(`${t}-05:00`));
  assert.equal(b('2027-01-13T08:30:00'), true); // miércoles
  assert.equal(b('2027-01-13T19:00:00'), false);
  assert.equal(b('2027-01-16T14:59:00'), true); // sábado
  assert.equal(b('2027-01-16T15:00:00'), false);
  assert.equal(b('2027-01-17T10:00:00'), false); // domingo
  assert.equal(b('2027-01-11T10:00:00'), false); // lunes de Reyes
});

test('teléfonos y texto para la plantilla', () => {
  assert.equal(telefonoWa('310 555 0101'), '573105550101');
  assert.equal(telefonoWa('+57 310-555-0101'), '573105550101');
  assert.equal(telefonoWa('5550101'), null);
  assert.equal(unaLinea('Nequi\n 310   555'), 'Nequi 310 555');
});

test('sin precio no se cobra y no sale en el catálogo público', () => {
  assert.equal(mensualidad('responde', [{ modulo: 'cobranza', activo: true }, { modulo: 'remarketing', activo: true, precio_mensual: 0 }], 1).total, 150000);
  assert.ok(!MODULOS_CATALOGO.includes('cobranza'));
});
