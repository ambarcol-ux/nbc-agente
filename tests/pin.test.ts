import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, pinCoincide, pinValido, esHash } from '../lib/pin.ts';

test('PIN guardado como hash', () => {
  const h = hashPin('4821');
  assert.ok(esHash(h));
  assert.ok(!h.includes('4821'));
  assert.notEqual(h, hashPin('4821')); // sal distinta cada vez
  assert.equal(pinCoincide(h, '4821'), true);
  assert.equal(pinCoincide(h, '4822'), false);
  assert.equal(pinCoincide(h, ''), false);
});

test('PIN viejo en texto plano todavía sirve (se migra al primer uso)', () => {
  assert.equal(pinCoincide('1234', '1234'), true);
  assert.equal(pinCoincide('1234', '12345'), false);
  assert.equal(pinCoincide(null, '1234'), false);
});

test('PIN válido: 4 a 8 números', () => {
  assert.equal(pinValido('1234'), true);
  assert.equal(pinValido('12345678'), true);
  assert.equal(pinValido('123'), false);
  assert.equal(pinValido('12a4'), false);
});
