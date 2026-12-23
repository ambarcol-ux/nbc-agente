// Notas de voz: voz a texto con Groq (Whisper) y, si está configurado, texto a voz con ElevenLabs.
const GROQ = 'https://api.groq.com/openai/v1/audio/transcriptions';
const ELEVEN = 'https://api.elevenlabs.io/v1';

/** Lo que queda en el chat cuando la nota de voz todavía no se pasa a texto o no se pudo. */
export const VOZ_SIN_AUTORIZAR = '(nota de voz: se pasa a texto cuando el cliente autorice sus datos)';
export const VOZ_FALLIDA = '(nota de voz que no se pudo escuchar)';

/** `aviso`: qué debe arreglar el equipo (clave o cupo de Groq). Sin aviso, el fallo es de ese audio o pasajero. */
export class ErrorVoz extends Error {
  aviso?: string;
  constructor(mensaje: string, aviso?: string) { super(mensaje); this.name = 'ErrorVoz'; this.aviso = aviso; }
}

/** Clave de Groq: hoy una sola para toda la plataforma. Si pasa a ser por empresa, solo cambia aquí. */
const claveGroq = () => process.env.GROQ_API_KEY?.trim();

/** Groq reconoce el formato por la extensión del archivo. */
export function extension(mime: string) {
  const m = mime.toLowerCase();
  if (/ogg|opus/.test(m)) return 'ogg';
  if (/audio\/(mpeg|mp3)/.test(m)) return 'mp3';
  return m.match(/wav|webm|flac/)?.[0] ?? 'm4a';
}

type Segmento = { text: string; no_speech_prob?: number; avg_logprob?: number };

/** Pasa una nota de voz a texto. Texto vacío si el audio no tiene voz. */
export async function vozATexto(audio: ArrayBuffer, mime: string) {
  const clave = claveGroq();
  if (!clave) throw new ErrorVoz('Falta GROQ_API_KEY', 'Las notas de voz no se están pasando a texto: falta la clave de Groq en la plataforma.');
  const pedir = () => {
    const form = new FormData();
    form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
    form.append('language', 'es');
    form.append('temperature', '0');
    form.append('response_format', 'verbose_json');
    form.append('file', new Blob([audio], { type: mime.split(';')[0] }), `nota.${extension(mime)}`);
    return fetch(GROQ, { method: 'POST', headers: { Authorization: `Bearer ${clave}` }, body: form, signal: AbortSignal.timeout(30_000) });
  };
  let r = await pedir();
  // Un tropiezo de Groq o el cupo por minuto: un solo reintento, si la espera es corta
  const espera = Number(r.headers.get('retry-after') ?? 1);
  if ((r.status === 429 || r.status >= 500) && espera <= 10) {
    await new Promise((ok) => setTimeout(ok, espera * 1000));
    r = await pedir();
  }
  const j = await r.json().catch(() => ({})) as { text?: string; duration?: number; segments?: Segmento[]; error?: { message?: string } };
  if (!r.ok) {
    throw new ErrorVoz(`Groq ${r.status}: ${j.error?.message ?? 'sin detalle'}`,
      r.status === 401 || r.status === 403 ? 'Las notas de voz no se están pasando a texto: Groq rechazó la clave de la plataforma.'
        : r.status === 429 ? 'Algunas notas de voz no se están pasando a texto: se llegó al límite de uso de Groq.' : undefined);
  }
  // Whisper inventa frases cuando solo hay silencio o ruido: esos tramos se descartan
  const segmentos = j.segments ?? [];
  const texto = segmentos.length ? segmentos.filter((s) => !((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -1)).map((s) => s.text).join('') : j.text ?? '';
  return { texto: texto.trim(), segundos: Math.ceil(j.duration ?? 0) };
}

/** Responder con voz es opcional: sin ElevenLabs configurado, el agente contesta por escrito. */
export const hayRespuestaConVoz = () => !!(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID);

export async function textoAVoz(texto: string, vozId?: string) {
  const voz = vozId || process.env.ELEVENLABS_VOICE_ID!;
  const r = await fetch(`${ELEVEN}/text-to-speech/${voz}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY!, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: texto, model_id: process.env.ELEVENLABS_TTS_MODEL || 'eleven_multilingual_v2' }),
  });
  if (!r.ok) throw new Error(`ElevenLabs TTS ${r.status}: ${await r.text()}`);
  return r.arrayBuffer();
}
