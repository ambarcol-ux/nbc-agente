import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cifrar } from '../lib/cifrado.ts';
import { claudeDe, problemaDeClave, SinClave } from '../lib/claude.ts';
process.env.IA_CLAVES_SECRETO = 'prueba-de-cifrado-con-llave-larga-123456';
process.env.ANTHROPIC_API_KEY = 'sk-ant-del-servidor';

const base = (anthropic_clave: string | null) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { anthropic_clave } }) }) }) }) }) as unknown as SupabaseClient;

test('cada empresa usa su propia clave, no la del servidor', async () => {
  assert.equal((await claudeDe(base(cifrar('sk-ant-de-la-empresa')), 'x')).apiKey, 'sk-ant-de-la-empresa');
});

test('sin clave o con clave ilegible la IA no funciona, aunque el servidor tenga una', async () => {
  await assert.rejects(claudeDe(base(null), 'x'), SinClave);
  await assert.rejects(claudeDe(base('basura'), 'x'), SinClave);
});

test('explica los problemas de la clave y deja pasar los demás fallos', () => {
  assert.match(problemaDeClave(new SinClave())!, /Falta la clave/);
  assert.match(problemaDeClave(Object.assign(new Error('invalid x-api-key'), { status: 401 }))!, /rechazó/);
  assert.match(problemaDeClave(new Error('Your credit balance is too low'))!, /saldo/);
  assert.equal(problemaDeClave(new Error('overloaded')), null);
});
