import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faltantes, pares, avance, pasosDelPlan, textoFormulario } from '../lib/formulario.ts';
import { conIva, incluyePlan, PLANES } from '../lib/planes.ts';

test('precios con IVA coinciden con la propuesta', () => {
  assert.equal(conIva(PLANES.responde.mensualidad), 178500);
  assert.equal(conIva(PLANES.crece.mensualidad), 357000);
  assert.equal(conIva(PLANES.responde.implementacion), 583100);
  assert.equal(conIva(PLANES.crece.implementacion), 1190000);
});

test('los dos planes llenan los 10 pasos', () => {
  assert.equal(pasosDelPlan('responde').length, 10);
  assert.equal(pasosDelPlan('crece').length, 10);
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
  assert.ok(incluyePlan('crece', 'responde'));
  assert.ok(!incluyePlan('responde', 'crece'));
  assert.ok(avance({}, 'responde') === 0);
});
