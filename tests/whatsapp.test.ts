import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { completarRegistro, conectarPropia, conectarPrueba, firmaValida, pinDe, verificacionDe } from '../lib/whatsapp.ts';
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

function metaPropia(token: object, tel: object, registro?: object) {
  const llamadas: { url: string; cuerpo?: string }[] = [];
  globalThis.fetch = (async (u: string | URL, o?: RequestInit) => {
    const url = String(u); llamadas.push({ url, cuerpo: o?.body as string | undefined });
    if (registro && url.endsWith('/register')) return new Response(JSON.stringify({ error: registro }), { status: 400 });
    return new Response(JSON.stringify(url.includes('debug_token') ? { data: token } : url.includes('phone_numbers') ? { data: [tel] } : { success: true }));
  }) as typeof fetch;
  return llamadas;
}
const BUENO = { app_id: '900', is_valid: true, expires_at: 0, scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'] };
const APP = { appId: '900', secreto: 'x', wabaId: 'w1', phoneNumberId: '55', token: 't' };

test('app propia: registra el número nuevo y suscribe la cuenta', async () => {
  const l = metaPropia(BUENO, { id: '55', display_phone_number: '+57 300', status: 'PENDING' });
  assert.equal(await conectarPropia(APP), '+57 300');
  assert.equal(JSON.parse(l.find((x) => x.url.endsWith('/55/register'))!.cuerpo!).pin, pinDe('55'));
  assert.ok(l.some((x) => x.url.endsWith('/w1/subscribed_apps')));
});

test('app propia: no vuelve a registrar un número ya conectado', async () => {
  const l = metaPropia(BUENO, { id: '55', display_phone_number: '+57 300', status: 'CONNECTED' });
  await conectarPropia(APP);
  assert.ok(!l.some((x) => x.url.endsWith('/register')));
});

test('app propia: rechaza tokens de otra app, temporales, sin permisos o vencidos sin tocar el número', async () => {
  for (const [t, m] of [[{ ...BUENO, app_id: '1' }, /otra app/], [{ ...BUENO, expires_at: 99 }, /temporal/], [{ ...BUENO, scopes: [] }, /permiso/], [{ ...BUENO, is_valid: false }, /válido/]] as const) {
    const l = metaPropia(t, { id: '55' });
    await assert.rejects(conectarPropia(APP), m);
    assert.equal(l.length, 1);
  }
});

test('app propia: pide el PIN si el número ya tenía uno', async () => {
  metaPropia(BUENO, { id: '55', status: 'PENDING' }, { code: 133005, message: 'PIN mismatch' });
  await assert.rejects(conectarPropia(APP), /PIN/);
});

test('webhook propio: cada empresa tiene su verificación y su firma', () => {
  assert.notEqual(verificacionDe('a'), verificacionDe('b'));
  const firma = 'sha256=' + crypto.createHmac('sha256', 'clave-a').update('{}').digest('hex');
  assert.ok(firmaValida('{}', firma, 'clave-a'));
  assert.ok(!firmaValida('{}', firma, 'clave-b'));
  assert.ok(!firmaValida('{}', firma)); // la de la plataforma no la acepta
});
