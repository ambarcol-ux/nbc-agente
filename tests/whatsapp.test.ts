import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completarRegistro, conectarPrueba, pinDe } from '../lib/whatsapp.ts';
process.env.IA_CLAVES_SECRETO = 'prueba-de-cifrado-con-llave-larga-123456';
process.env.NEXT_PUBLIC_META_APP_ID = '1'; process.env.META_APP_SECRET = 's';

function meta() {
  const llamadas: { url: string; cuerpo?: string }[] = [];
  globalThis.fetch = (async (u: string | URL, o?: RequestInit) => {
    const url = String(u); llamadas.push({ url, cuerpo: o?.body as string | undefined });
    const j = url.includes('oauth') ? { access_token: 't' } : url.includes('phone_numbers') ? { data: [{ id: '55', display_phone_number: '+1 555' }] } : { display_phone_number: '+57 300', verified_name: 'X', success: true };
    return new Response(JSON.stringify(j));
  }) as typeof fetch;
  return llamadas;
}

test('PIN de 6 dígitos, estable y distinto por número', () => {
  assert.match(pinDe('123'), /^\d{6}$/);
  assert.equal(pinDe('123'), pinDe('123'));
  assert.notEqual(pinDe('123'), pinDe('124'));
});

test('suscribe la cuenta de la empresa y registra su número', async () => {
  const l = meta();
  const r = await completarRegistro('c', 'waba9', '77', false, async () => true);
  assert.equal(r.phoneNumberId, '77');
  assert.ok(l.some((x) => x.url.endsWith('/waba9/subscribed_apps')));
  assert.equal(JSON.parse(l.find((x) => x.url.endsWith('/77/register'))!.cuerpo!).pin, pinDe('77'));
});

test('con coexistencia busca el número y no lo registra', async () => {
  const l = meta();
  assert.equal((await completarRegistro('c', 'waba9', undefined, true, async () => true)).phoneNumberId, '55');
  assert.ok(!l.some((x) => x.url.includes('/register')));
});

test('no toca un número que ya es de otra empresa', async () => {
  const l = meta();
  await assert.rejects(completarRegistro('c', 'waba9', '77', false, async () => false), /otra empresa/);
  assert.ok(!l.some((x) => /subscribed_apps|register/.test(x.url)));
});

test('número de prueba: suscribe la cuenta sin registrar el número', async () => {
  const l = meta();
  assert.equal(await conectarPrueba('waba9', '55', 't'), '+1 555');
  assert.ok(l.some((x) => x.url.endsWith('/waba9/subscribed_apps')));
  assert.ok(!l.some((x) => x.url.includes('/register')));
});

test('número de prueba: rechaza un número de otra cuenta', async () => {
  const l = meta();
  await assert.rejects(conectarPrueba('waba9', '77', 't'), /no pertenece/);
  assert.ok(!l.some((x) => x.url.includes('subscribed_apps')));
});
