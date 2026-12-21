import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { ipPrivada, enlacePublico } from '../lib/red.ts';
import { firmaWompiValida, valorAlcanza } from '../lib/pagos.ts';

test('bloquea IPs internas y de metadatos', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1']) assert.equal(ipPrivada(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '190.85.1.1', '2800:3f0:4005::200e']) assert.equal(ipPrivada(ip), false, ip);
});

test('enlaces: solo http(s) públicos, sin usuario ni puertos raros', async () => {
  for (const u of ['file:///etc/passwd', 'http://localhost/x', 'http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data/', 'http://u:p@8.8.8.8/', 'http://8.8.8.8:6379/', 'gopher://8.8.8.8/'])
    assert.equal(await enlacePublico(u), null, u);
  assert.ok(await enlacePublico('https://8.8.8.8/'));
});

test('pago: el valor debe alcanzar el cobro', () => {
  assert.equal(valorAlcanza(100000, 100000), true);
  assert.equal(valorAlcanza(99999.5, 100000), true);
  assert.equal(valorAlcanza(1000, 100000), false);
  assert.equal(valorAlcanza(undefined, 100000), false);
  assert.equal(valorAlcanza(NaN, 100000), false);
});

test('firma de Wompi', () => {
  const data = { transaction: { id: 't1', status: 'APPROVED', amount_in_cents: 500000 } };
  const props = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
  const ts = 1700000000;
  const checksum = crypto.createHash('sha256').update(`t1APPROVED500000${ts}secreto`).digest('hex');
  assert.equal(firmaWompiValida({ data, signature: { properties: props, checksum }, timestamp: ts }, 'secreto'), true);
  assert.equal(firmaWompiValida({ data, signature: { properties: props, checksum }, timestamp: ts }, 'otro'), false);
  assert.equal(firmaWompiValida({ data, timestamp: ts }, 'secreto'), false);
});
