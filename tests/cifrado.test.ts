import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cifrar, descifrar } from '../lib/cifrado.ts';
process.env.IA_CLAVES_SECRETO = 'prueba-de-cifrado-con-llave-larga-123456';

test('la clave cifrada se recupera igual y no queda en claro', () => {
  const clave = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
  const c = cifrar(clave);
  assert.ok(!c.includes('sk-ant'));
  assert.equal(descifrar(c), clave);
  assert.notEqual(cifrar(clave), c, 'cada cifrado usa un vector distinto');
});

test('un texto alterado no se puede descifrar', () => {
  const c = cifrar('sk-ant-secreta');
  const partes = c.split('.'); partes[3] = Buffer.from('otra cosa').toString('base64');
  assert.throws(() => descifrar(partes.join('.')));
});
