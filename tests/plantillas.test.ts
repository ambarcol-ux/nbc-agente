import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cuerpoPlantilla, errorDeMeta, errorPlantilla, nombrePlantilla, PLANTILLAS_LISTAS, type NuevaPlantilla } from '../lib/plantillas.ts';
import { crearPlantilla, listarPlantillas } from '../lib/whatsapp.ts';

const base: NuevaPlantilla = { nombre: 'pago', categoria: 'UTILITY', idioma: 'es_CO', texto: 'Hola {{1}}, debes {{2}}. Gracias.', ejemplos: ['Laura', '$10.000'] };

test('nombre como lo pide Meta', () => assert.equal(nombrePlantilla('Recordatorio de Atención 2'), 'recordatorio_de_atencion_2'));

test('acepta una plantilla correcta y las que vienen listas', () => {
  assert.equal(errorPlantilla(base), null);
  for (const l of PLANTILLAS_LISTAS) assert.equal(errorPlantilla({ ...l, idioma: 'es_CO' }), null, l.nombre);
});

test('rechaza lo que Meta no acepta', () => {
  const mal = (c: Partial<NuevaPlantilla>, re: RegExp) => assert.match(errorPlantilla({ ...base, ...c }) ?? '', re);
  mal({ nombre: 'Pago Uno' }, /nombre/);
  mal({ nombre: '_' }, /nombre/);
  mal({ texto: ' ' }, /texto/);
  mal({ texto: 'a'.repeat(1025) }, /1\.024/);
  mal({ texto: 'Hola {{nombre}}, gracias.' }, /mal escrita/);
  mal({ texto: 'Hola {{1}, gracias.' }, /mal escrita/);
  mal({ texto: 'Hola {{1}} y {{3}}, gracias.' }, /seguidas/);
  mal({ texto: '{{1}}, hola.' }, /empezar ni terminar/);
  mal({ texto: 'Hola {{1}}' }, /empezar ni terminar/);
  mal({ ejemplos: ['Laura', ' '] }, /ejemplo/);
});

test('arma los ejemplos en el orden de las variables', () => {
  assert.deepEqual(cuerpoPlantilla({ ...base, ejemplos: ['Laura', '$10.000', 'sobra'] }).components, [{ type: 'BODY', text: base.texto, example: { body_text: [['Laura', '$10.000']] } }]);
  assert.ok(!('example' in cuerpoPlantilla({ ...base, texto: 'Hola.', ejemplos: [] }).components[0]));
});

test('la crea en la cuenta de la empresa y lee todas las páginas', async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (u: string | URL, o?: RequestInit) => {
    const url = String(u); urls.push(`${o?.method} ${url}`);
    if (o?.method === 'POST') return Response.json({ id: '1', status: 'PENDING', category: 'UTILITY' });
    return Response.json(url.includes('after=B') ? { data: [{ id: '2' }] } : { data: [{ id: '1' }], paging: { next: 'x', cursors: { after: 'B' } } });
  }) as typeof fetch;
  assert.equal((await crearPlantilla('waba9', 't', base)).status, 'PENDING');
  assert.match(urls[0], /^POST .*\/waba9\/message_templates$/);
  assert.deepEqual((await listarPlantillas('waba9', 't')).map((p) => p.id), ['1', '2']);
});

test('explica el token vencido', async () => {
  globalThis.fetch = (async () => Response.json({ error: { code: 190, message: 'expired' } }, { status: 401 })) as typeof fetch;
  await assert.rejects(listarPlantillas('waba9', 't'), (e) => /venció/.test(errorDeMeta(e)));
});
