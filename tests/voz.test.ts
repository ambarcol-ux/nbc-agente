import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorVoz, extension, hayRespuestaConVoz, vozATexto } from '../lib/voz.ts';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; delete process.env.GROQ_API_KEY; });
const audio = new Uint8Array([1, 2, 3]).buffer;

/** Groq de mentira: contesta en orden y guarda lo que recibió. */
function groq(...respuestas: { estado?: number; cuerpo: unknown; cabeceras?: Record<string, string> }[]) {
  process.env.GROQ_API_KEY = 'gsk_prueba';
  const pedidos: { url: string; clave: string | null; form: FormData }[] = [];
  globalThis.fetch = (async (url: string, o: RequestInit) => {
    pedidos.push({ url, clave: new Headers(o.headers).get('authorization'), form: o.body as FormData });
    const r = respuestas[Math.min(pedidos.length, respuestas.length) - 1];
    return new Response(JSON.stringify(r.cuerpo), { status: r.estado ?? 200, headers: r.cabeceras });
  }) as typeof fetch;
  return pedidos;
}

test('la nota de WhatsApp llega a Groq como ogg, en español y con la clave', async () => {
  const p = groq({ cuerpo: { text: ' Hola, ¿tienen domicilio? ', duration: 4.2, segments: [{ text: ' Hola, ¿tienen domicilio?', no_speech_prob: 0.01, avg_logprob: -0.2 }] } });
  assert.deepEqual(await vozATexto(audio, 'audio/ogg; codecs=opus'), { texto: 'Hola, ¿tienen domicilio?', segundos: 5 });
  assert.equal(p.length, 1);
  assert.equal(p[0].url, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(p[0].clave, 'Bearer gsk_prueba');
  assert.equal(p[0].form.get('language'), 'es');
  assert.equal((p[0].form.get('file') as File).name, 'nota.ogg');
});

test('extensión según el formato de cada canal', () => {
  assert.deepEqual(['audio/ogg', 'audio/mpeg', 'audio/mp4', 'video/mp4', 'audio/aac', 'audio/wav', ''].map(extension), ['ogg', 'mp3', 'm4a', 'm4a', 'm4a', 'wav', 'm4a']);
});

test('lo que Whisper inventa en silencio no llega al chat', async () => {
  groq({ cuerpo: { text: 'Gracias por ver el video', duration: 3, segments: [{ text: 'Gracias por ver el video', no_speech_prob: 0.9, avg_logprob: -1.4 }] } });
  assert.equal((await vozATexto(audio, 'audio/ogg')).texto, '');
});

test('reintenta una vez si la espera es corta', async () => {
  const p = groq({ estado: 429, cuerpo: {}, cabeceras: { 'retry-after': '0' } }, { cuerpo: { text: 'listo', duration: 1 } });
  assert.equal((await vozATexto(audio, 'audio/ogg')).texto, 'listo');
  assert.equal(p.length, 2);
});

test('cupo agotado, clave mala o sin clave: avisa qué arreglar, sin insistir', async () => {
  const aviso = (re: RegExp) => (e: unknown) => e instanceof ErrorVoz && re.test(e.aviso ?? '');
  const p = groq({ estado: 429, cuerpo: { error: { message: 'limit' } }, cabeceras: { 'retry-after': '3600' } });
  await assert.rejects(vozATexto(audio, 'audio/ogg'), aviso(/límite/));
  assert.equal(p.length, 1);
  groq({ estado: 401, cuerpo: {} });
  await assert.rejects(vozATexto(audio, 'audio/ogg'), aviso(/rechazó/));
  delete process.env.GROQ_API_KEY;
  await assert.rejects(vozATexto(audio, 'audio/ogg'), aviso(/falta la clave/));
});

test('sin ElevenLabs se responde por escrito', () => {
  delete process.env.ELEVENLABS_API_KEY;
  assert.equal(hayRespuestaConVoz(), false);
});
