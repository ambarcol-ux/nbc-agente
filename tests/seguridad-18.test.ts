import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.IA_CLAVES_SECRETO = 'prueba-de-cifrado-con-llave-larga-123456';
import { abrir, cifrar, estaCifrado } from '../lib/cifrado.ts';
import { cifrarPendientes } from '../lib/cifrar-pendientes.ts';
import { datosToken, DIAS_SESION, sesionVencida } from '../lib/vigencia.ts';
import { ErrorVisible, mensajeVisible } from '../lib/errores.ts';
import { politica } from '../lib/csp.ts';
import { enviar, type ConfigSiigo, type Documento } from '../lib/siigo.ts';
import { crearEnlace } from '../lib/pagos.ts';
import { graph } from '../lib/whatsapp.ts';

test('los tokens cifrados se abren y los viejos sin cifrar siguen sirviendo', () => {
  for (const t of ['EAAGabc123', '1//0abc-def', 'prv_prod_abc', 'v1.no-es-nuestro', '']) {
    assert.equal(estaCifrado(t), false, t);
    assert.equal(abrir(t), t);
    assert.equal(estaCifrado(cifrar(t)), true, t);
    assert.equal(abrir(cifrar(t)), t);
  }
});

test('Meta y la pasarela reciben el token real, no el cifrado', async (t) => {
  const vistos: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, o: RequestInit) => {
    vistos.push(`${url} ${(o.headers as Record<string, string>).Authorization}`);
    return Response.json({ data: { id: 'x1' } });
  });
  await graph('123/messages', cifrar('EAAreal'), {});
  await crearEnlace('wompi', cifrar('prv_test_real'), { referencia: 'R', valor: 1000, descripcion: 'd' });
  assert.match(vistos[0], /Bearer EAAreal$/);
  assert.match(vistos[1], /^https:\/\/sandbox\.wompi\.co.*Bearer prv_test_real$/);
});

test('la tarea diaria cifra solo lo que falta', async () => {
  const filas = [{ id: 'a', wa_token: 'EAAviejo' }, { id: 'b', wa_token: cifrar('EAAnuevo') }] as Record<string, string>[];
  const cambios: Record<string, string>[] = [];
  const sb = { from: (tabla: string) => ({
    select: (cols: string) => { const c = cols.split(', ')[1]; const q = { not: () => q, then: (ok: (v: unknown) => void) => ok({ data: tabla === 'negocios' ? filas.filter((f) => f[c]) : [], error: null }) }; return q; },
    update: (v: Record<string, string>) => { const q = { eq: (_: string, id: string) => { cambios.push({ id, ...v }); return q; }, not: async () => ({ error: null }) }; return q; },
  }) } as unknown as Parameters<typeof cifrarPendientes>[0];
  assert.equal(await cifrarPendientes(sb), 1);
  assert.equal(cambios[0].id, 'a');
  assert.equal(abrir(cambios[0].wa_token), 'EAAviejo');
});

test('la sesión vence a los días fijados desde que entró, aunque el token se renueve', () => {
  const ahora = Date.parse('2027-01-20T00:00:00Z'), hace = (d: number) => ({ sub: 'u', amr: [{ method: 'password', timestamp: ahora / 1000 - d * 86400 }] });
  assert.equal(sesionVencida(hace(DIAS_SESION - 1), ahora), false);
  assert.equal(sesionVencida(hace(DIAS_SESION + 1), ahora), true);
  assert.equal(sesionVencida({ sub: 'u' }, ahora), false, 'sin la hora de entrada no se saca a nadie');
  const token = `x.${Buffer.from(JSON.stringify(hace(1))).toString('base64url')}.y`;
  assert.equal(datosToken(token)?.sub, 'u');
  assert.equal(datosToken('basura'), null);
});

test('los errores internos no llegan a la pantalla', () => {
  assert.equal(mensajeVisible(new Error('duplicate key value violates "negocios_pkey"'), 'No se pudo'), 'No se pudo');
  assert.equal(mensajeVisible(new ErrorVisible('Ese número ya está conectado'), 'No se pudo'), 'Ese número ya está conectado');
  assert.equal(mensajeVisible(Object.assign(new Error('Meta 400: {...}'), { meta: { code: 190 } }), 'No se pudo'), 'No se pudo (código 190 de Meta)');
});

test('CSP: con nonce no se permiten scripts en línea', () => {
  const s = (p: string) => p.split('; ').find((x) => x.startsWith('script-src'))!;
  assert.ok(!s(politica('abc')).includes('unsafe-inline') && s(politica('abc')).includes("'nonce-abc'"));
});

test('Siigo: otra empresa con el mismo usuario y una llave falsa no usa la sesión de la primera', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string, o: RequestInit) => {
    if (String(url).endsWith('/auth')) return JSON.parse(String(o.body)).access_key === 'buena' ? Response.json({ access_token: 'tok', expires_in: 86400 }) : Response.json({}, { status: 401 });
    return Response.json({ id: '1', name: 'FV-1' });
  });
  const c = { usuario: 'a@a.co', llave: cifrar('buena'), documento_factura: 1, forma_pago: 1, vendedor: 1 } as unknown as ConfigSiigo;
  const d = { tipo: 'factura', tercero_documento: '1', tercero_nombre: 'x', items: [], total: 0 } as Documento;
  assert.equal((await enviar(c, d)).numero, 'FV-1');
  await assert.rejects(enviar({ ...c, llave: 'falsa' }, d), /Siigo no aceptó/);
});
