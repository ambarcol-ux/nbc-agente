import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { firmaWompiValida } from '../lib/pagos.ts';
import { textoCorto } from '../lib/agenda.ts';

test('firma de eventos de Wompi', () => {
  const data = { transaction: { id: 't1', status: 'APPROVED', amount_in_cents: 5000000 } };
  const props = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
  const checksum = crypto.createHash('sha256').update('t1APPROVED5000000' + 1700000000 + 'secreto').digest('hex');
  assert.ok(firmaWompiValida({ data, signature: { properties: props, checksum }, timestamp: 1700000000 }, 'secreto'));
  assert.ok(!firmaWompiValida({ data, signature: { properties: props, checksum }, timestamp: 1700000000 }, 'otro'));
});

test('horas de la agenda caben en un botón de Instagram (20 caracteres) y van en hora de Bogotá', () => {
  const d = new Date('2026-12-16T17:30:00Z'); // 12:30 p. m. en Bogotá, miércoles
  assert.equal(textoCorto(d), 'mié 16 dic 12:30pm');
  assert.ok(textoCorto(d).length <= 20);
});
