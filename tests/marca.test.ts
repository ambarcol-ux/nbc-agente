import test from 'node:test';
import assert from 'node:assert/strict';
import { MARCAS, marcaPorClave, marcaDeAgencia } from '../lib/marca.ts';

const nbc = { nombre: 'Neuro Business Center', logo_url: null, color_primario: '#5B4BDB', color_secundario: '#4535C2' };

test('sin variable, o con una desconocida, la marca es TuChat', () => {
  assert.equal(marcaPorClave(undefined), MARCAS.tuchat);
  assert.equal(marcaPorClave('otra'), MARCAS.tuchat);
  assert.equal(marcaPorClave(' NBC '), MARCAS.nbc);
});

test('la agencia con los datos de NBC toma la marca activa, en los dos sentidos', () => {
  const t = marcaDeAgencia(nbc, MARCAS.tuchat);
  assert.equal(t.nombre, 'TuChat');
  assert.deepEqual(t.colores, MARCAS.tuchat.colores);
  assert.equal(t.logo, MARCAS.tuchat.logo);
  const deTuchat = { ...nbc, nombre: 'TuChat', color_primario: '#2b4bff', color_secundario: '#1e37cc' };
  assert.equal(marcaDeAgencia(deTuchat, MARCAS.nbc).nombre, 'Neuro Business Center');
  assert.deepEqual(marcaDeAgencia(deTuchat, MARCAS.nbc).colores, MARCAS.nbc.colores);
});

test('la marca blanca personalizada se respeta', () => {
  const m = marcaDeAgencia({ nombre: 'Mi Agencia', logo_url: 'https://x.co/l.png', color_primario: '#112233', color_secundario: '#001122' }, MARCAS.tuchat);
  assert.equal(m.nombre, 'Mi Agencia');
  assert.equal(m.logo, null);
  assert.equal(m.logoPropio, 'https://x.co/l.png');
  assert.equal(m.colores.primario, '#112233');
});
