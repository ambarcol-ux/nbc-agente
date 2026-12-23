import { test } from 'node:test';
import assert from 'node:assert/strict';
import { borrarComentario, comentarios, errorInstagram, mensajePrivado, ocultarComentario, permitePrivado, publicaciones, responderComentario } from '../lib/instagram.ts';

type Llamada = { metodo?: string; url: string; cuerpo?: unknown };
function meta(resp: unknown, status = 200) {
  const l: Llamada[] = [];
  globalThis.fetch = (async (u: string | URL, o?: RequestInit) => { l.push({ metodo: o?.method, url: String(u), cuerpo: o?.body ? JSON.parse(String(o.body)) : undefined }); return Response.json(resp, { status }); }) as typeof fetch;
  return l;
}

test('lee publicaciones y comentarios, también si vienen vacíos', async () => {
  meta({ username: 'tienda', media: { data: [{ id: '1' }] } });
  assert.deepEqual(await publicaciones('9', 't'), { usuario: 'tienda', lista: [{ id: '1' }] });
  meta({ username: 'tienda' });
  assert.deepEqual((await publicaciones('9', 't')).lista, []);
  const l = meta({ data: [{ id: 'c' }] });
  assert.equal((await comentarios('1', 't')).length, 1);
  assert.match(l[0].url, /\/1\/comments\?fields=.*replies/);
});

test('responde, oculta y borra en el comentario indicado', async () => {
  const l = meta({ success: true });
  await responderComentario('55', 't', 'Hola');
  await ocultarComentario('55', 't', true);
  await borrarComentario('55', 't');
  assert.deepEqual(l.map((x) => `${x.metodo} ${x.url.split('/').slice(4).join('/')}`), ['POST 55/replies', 'POST 55?hide=true', 'DELETE 55']);
  assert.deepEqual(l[0].cuerpo, { message: 'Hola' });
});

test('el mensaje privado va por la página y al comentario', async () => {
  const l = meta({ recipient_id: '7', message_id: 'm' });
  assert.equal((await mensajePrivado('100', 't', '55', 'Info')).recipient_id, '7');
  assert.match(l[0].url, /\/100\/messages$/);
  assert.deepEqual(l[0].cuerpo, { recipient: { comment_id: '55' }, message: { text: 'Info' } });
});

test('mensaje privado solo dentro de 7 días', () => {
  const ahora = Date.parse('2026-12-22T00:00:00Z');
  assert.equal(permitePrivado('2026-12-16T00:00:00+0000', ahora), true);
  assert.equal(permitePrivado('2026-12-14T00:00:00+0000', ahora), false);
});

test('explica los errores de Meta', async () => {
  meta({ error: { code: 190, message: 'expired' } }, 401);
  await assert.rejects(comentarios('1', 't'), (e) => /venció/.test(errorInstagram(e)));
  meta({ error: { code: 200, message: 'ads_read' } }, 403);
  await assert.rejects(comentarios('1', 't'), (e) => /permisos.*ads_read/.test(errorInstagram(e)));
});
