import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faltantes, pares, avance, pasosDelPlan, textoFormulario } from '../lib/formulario.ts';
import { conIva, incluyePlan, PLANES } from '../lib/planes.ts';

test('precios con IVA coinciden con la propuesta', () => {
  assert.equal(conIva(PLANES.responde.mensualidad), 177310);
  assert.equal(conIva(PLANES.vende.mensualidad), 355810);
  assert.equal(conIva(PLANES.crece.mensualidad), 1059100);
  assert.equal(conIva(PLANES.responde.implementacion), 583100);
  assert.equal(conIva(PLANES.crece.implementacion), 2249100);
});

test('el paso 10 solo aparece en Vende y Crece', () => {
  assert.equal(pasosDelPlan('responde').length, 9);
  assert.equal(pasosDelPlan('vende').length, 10);
});

test('avisa lo que falta antes de enviar', () => {
  const f = faltantes({ nombre: 'X' }, 'responde');
  assert.ok(f.some((x) => x.campo.includes('Horarios')));
  assert.ok(!f.some((x) => x.campo === 'Nombre del negocio'));
});

test('convierte pregunta → respuesta', () => {
  assert.deepEqual(pares('¿Abren domingo? → Sí, de 8 a 2\nlínea suelta'), [{ pregunta: '¿Abren domingo?', respuesta: 'Sí, de 8 a 2' }]);
});

test('no usa chats sin autorización', () => {
  assert.ok(!textoFormulario({ chats: 'secreto', chats_autorizados: 'No' }).includes('secreto'));
  assert.ok(textoFormulario({ chats: 'ok', chats_autorizados: 'Sí' }).includes('ok'));
});

test('indicadores por plan', () => {
  assert.ok(incluyePlan('crece', 'vende'));
  assert.ok(!incluyePlan('responde', 'vende'));
  assert.ok(avance({}, 'responde') === 0);
});
