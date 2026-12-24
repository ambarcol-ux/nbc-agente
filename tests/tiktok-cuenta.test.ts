import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cifrar, descifrar } from '../lib/cifrado.ts';
import { cuentaTiktok } from '../lib/tiktok-cuenta.ts';

process.env.IA_CLAVES_SECRETO = 'a'.repeat(64);
process.env.TIKTOK_APP_ID = 'app1';
process.env.TIKTOK_APP_SECRET = 'secreto';

type Fila = Record<string, string>;
const vencida = (): Fila => ({ negocio_id: 'n1', business_id: 'biz', acceso_cifrado: cifrar('viejo'), renovacion_cifrada: cifrar('r1'), acceso_vence_at: new Date(Date.now() - 1000).toISOString(), renovacion_vence_at: '', updated_at: new Date(Date.now() - 86400e3).toISOString() });

/** Tabla con una sola fila; `fallos` son los guardados de claves que se pierden. */
function base(f: Fila, fallos = 0) {
  const from = () => {
    const filtros: [string, string][] = [];
    let cambios: Fila | undefined;
    const correr = () => {
      const toca = filtros.every(([c, v]) => f[c] === v);
      if (cambios?.acceso_cifrado && fallos-- > 0) return { data: null, error: { message: 'sin conexión' } };
      if (cambios && toca) Object.assign(f, cambios);
      return { data: toca ? [{ ...f }] : [], error: null };
    };
    const q = {
      select: () => q, update: (c: Fila) => { cambios = c; return q; }, eq: (c: string, v: string) => { filtros.push([c, v]); return q; },
      maybeSingle: async () => ({ data: correr().data?.[0] ?? null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(correr()).then(ok),
    };
    return q;
  };
  return { from } as unknown as Parameters<typeof cuentaTiktok>[0];
}

/** TikTok con la regla nueva: cada renovación anula la clave anterior. */
function tiktok() {
  let vigente = 'r1', n = 1;
  globalThis.fetch = (async (_: string | URL, o?: RequestInit) => {
    const { refresh_token } = JSON.parse(String(o?.body));
    await new Promise((r) => setTimeout(r, 50));
    if (refresh_token !== vigente) return Response.json({ code: 40002, message: 'invalid refresh token' });
    vigente = `r${++n}`;
    return Response.json({ code: 0, data: { access_token: `a${n}`, refresh_token: vigente, expires_in: 86400, refresh_token_expires_in: 26006009, open_id: 'biz' } });
  }) as typeof fetch;
  return { renovaciones: () => n - 1 };
}

test('guarda la clave de renovación nueva y su vencimiento real', async () => {
  const f = vencida(), t = tiktok(), sb = base(f);
  assert.equal((await cuentaTiktok(sb, 'n1'))?.acceso, 'a2');
  assert.equal(descifrar(f.renovacion_cifrada), 'r2');
  assert.ok(Math.abs(Date.parse(f.renovacion_vence_at) - Date.now() - 26006009e3) < 5000);
  // Al día siguiente renueva con la última, no con la primera
  Object.assign(f, { acceso_vence_at: new Date(0).toISOString(), updated_at: new Date(0).toISOString() });
  assert.equal((await cuentaTiktok(sb, 'n1'))?.acceso, 'a3');
  assert.equal(t.renovaciones(), 2);
});

test('varios mensajes a la vez renuevan una sola vez', async () => {
  const f = vencida(), t = tiktok(), sb = base(f);
  const r = await Promise.all([1, 2, 3, 4].map(() => cuentaTiktok(sb, 'n1')));
  assert.deepEqual(r.map((x) => x?.acceso), ['a2', 'a2', 'a2', 'a2']);
  assert.equal(t.renovaciones(), 1);
  assert.equal(descifrar(f.renovacion_cifrada), 'r2');
});

test('reintenta si la base de datos falla al guardar la clave nueva', async () => {
  const f = vencida(); tiktok();
  assert.equal((await cuentaTiktok(base(f, 2), 'n1'))?.acceso, 'a2');
  assert.equal(descifrar(f.renovacion_cifrada), 'r2');
});

test('si TikTok ya no acepta la clave, falla de una vez y libera el turno', async () => {
  const f = vencida(); tiktok();
  f.renovacion_cifrada = cifrar('otra');
  await assert.rejects(cuentaTiktok(base(f), 'n1'), /40002/);
  assert.equal(Date.parse(f.updated_at), 0);
});
