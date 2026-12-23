import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { canjearCodigo, enviarBotones, enviarTexto, faltanPermisos, firmaTiktok, idCorto, leerAviso, urlPermiso } from '../lib/tiktok.ts';

process.env.TIKTOK_APP_ID = 'app1';
process.env.TIKTOK_APP_SECRET = 'secreto';
process.env.NEXT_PUBLIC_SITIO_URL = 'https://www.tuchat.app/';

function tiktok(data: unknown, code = 0) {
  const l: { url: string; cuerpo: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (u: string | URL, o?: RequestInit) => { l.push({ url: String(u), cuerpo: o?.body ? JSON.parse(String(o.body)) : {} }); return Response.json({ code, message: code ? 'fallo' : 'OK', data }); }) as typeof fetch;
  return l;
}
const aviso = (contenido: object, event = 'im_receive_msg') => ({ event, user_openid: 'biz', content: JSON.stringify({ type: 'text', message_id: 'm1', conversation_id: 'c1', from: 'ana', from_user: { id: 'u1' }, text: { body: 'Hola' }, ...contenido }) });

test('la dirección de permiso regresa a la registrada, terminada en /', () => {
  const q = new URL(urlPermiso('n.x')).searchParams;
  assert.equal(q.get('redirect_uri'), 'https://www.tuchat.app/api/tiktok/callback/');
  assert.equal(q.get('client_key'), 'app1');
  assert.equal(q.get('disable_auto_auth'), '1');
  assert.match(q.get('scope')!, /message\.list\.send/);
});

test('canjea el código y detecta si faltó autorizar los mensajes', async () => {
  const l = tiktok({ access_token: 'a', refresh_token: 'r', expires_in: 86400, refresh_token_expires_in: 31536000, open_id: 'biz', scope: 'user.info.basic,message.list.read,message.list.send,message.list.manage' });
  const c = await canjearCodigo('cod');
  assert.equal(l[0].cuerpo.auth_code, 'cod');
  assert.equal(c.businessId, 'biz');
  assert.equal(faltanPermisos(c), false);
  assert.equal(faltanPermisos({ ...c, permisos: ['user.info.basic', 'message.list.read'] }), true);
});

test('un código distinto de 0 es un error aunque TikTok responda 200', async () => {
  tiktok({}, 40002);
  await assert.rejects(() => enviarTexto('biz', 't', 'c1', 'Hola'), /TikTok 40002: fallo/);
});

test('los botones van en una tarjeta y el texto largo antes, aparte', async () => {
  const l = tiktok({ message: { message_id: 'x' } });
  const b = [{ id: 'ley1581_si', titulo: 'Sí, autorizo' }, { id: 'ley1581_no', titulo: 'No autorizo' }];
  assert.equal(await enviarBotones('biz', 't', 'c1', 'x'.repeat(41), b), 'x');
  assert.deepEqual(l.map((x) => x.cuerpo.message_type), ['TEXT', 'TEMPLATE']);
  const t = l[1].cuerpo.template as { title: string; buttons: { id: string }[] };
  assert.ok(t.title.length <= 40);
  assert.deepEqual(t.buttons.map((x) => x.id), ['ley1581_si', 'ley1581_no']);
  l.length = 0;
  await enviarBotones('biz', 't', 'c1', '¿Qué horario?', b);
  assert.equal(l.length, 1);
});

test('el id de un horario cabe en 40 letras y conserva la hora', () => {
  for (const servicio of ['', 'Limpieza dental', 'Blanqueamiento dental completo', 'Otorrinolaringologíaavanzada']) {
    const id = idCorto(`citamas|2026-12-23T15:00:00.000Z|${servicio}`);
    assert.ok(id.length <= 40, id);
    const [accion, iso, s] = id.split('|');
    assert.equal(accion, 'citamas');
    assert.equal(new Date(iso).toISOString(), '2026-12-23T15:00:00.000Z');
    assert.ok(servicio.startsWith(s) && s === s.trimEnd());
  }
  assert.equal(idCorto('cita|2026-12-23T15:00:00.000Z|Blanqueamiento dental completo'), 'cita|2026-12-23T15:00Z|Blanqueamiento');
});

test('la firma exige el secreto, el cuerpo exacto y una hora cercana', () => {
  const ahora = 1_700_000_000_000, t = ahora / 1000;
  const f = (cuerpo: string, s = 'secreto', seg = t) => `t=${seg},s=${crypto.createHmac('sha256', s).update(`${seg}.${cuerpo}`).digest('hex')}`;
  assert.equal(firmaTiktok('{}', f('{}'), ahora), true);
  assert.equal(firmaTiktok('{ }', f('{}'), ahora), false);
  assert.equal(firmaTiktok('{}', f('{}', 'otro'), ahora), false);
  assert.equal(firmaTiktok('{}', f('{}', 'secreto', t - 3600), ahora), false);
  assert.equal(firmaTiktok('{}', null, ahora), false);
  assert.equal(firmaTiktok('{}', 'basura', ahora), false);
});

test('lee mensajes, botones e imágenes', () => {
  const m = leerAviso(aviso({ reply_source_payload: { reply_source_unique_id: 'ley1581_si' } }))!;
  assert.deepEqual([m.businessId, m.conversacion, m.texto, m.boton, m.perfil, m.propio], ['biz', 'c1', 'Hola', 'ley1581_si', '@ana', false]);
  assert.equal(leerAviso(aviso({ type: 'image', text: undefined, image: { media_id: 'i' } }))!.tipo, 'imagen');
});

test('ignora lo que no es un mensaje nuevo y lo que envió TuChat', () => {
  assert.equal(leerAviso(aviso({}, 'im_mark_read_msg')), null);
  assert.equal(leerAviso(aviso({ type: 'reaction', text: undefined })), null);
  assert.equal(leerAviso(aviso({ message_tag: { source: 'API' } }, 'im_send_msg')), null);
  assert.equal(leerAviso(aviso({ message_tag: { source: 'OTHERS' } }, 'im_send_msg')), null);
  assert.equal(leerAviso(aviso({ message_tag: { source: 'APP' } }, 'im_send_msg'))!.propio, true);
});
