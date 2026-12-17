// Notas de voz con ElevenLabs: voz a texto (Scribe) y texto a voz.
const BASE = 'https://api.elevenlabs.io/v1';
const clave = () => process.env.ELEVENLABS_API_KEY!;

export async function vozATexto(audio: ArrayBuffer, mime: string) {
  const form = new FormData();
  form.append('model_id', process.env.ELEVENLABS_STT_MODEL || 'scribe_v2');
  form.append('language_code', 'spa');
  form.append('file', new Blob([audio], { type: mime }), 'nota.ogg');
  const r = await fetch(`${BASE}/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': clave() }, body: form });
  const j = await r.json();
  if (!r.ok) throw new Error(`ElevenLabs STT ${r.status}: ${JSON.stringify(j?.detail ?? j)}`);
  const palabras: { end?: number }[] = j.words ?? [];
  const segundos = palabras.length ? Math.ceil(palabras[palabras.length - 1].end ?? 0) : 0;
  return { texto: (j.text as string).trim(), segundos };
}

export async function textoAVoz(texto: string, vozId?: string) {
  const voz = vozId || process.env.ELEVENLABS_VOICE_ID!;
  const r = await fetch(`${BASE}/text-to-speech/${voz}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': clave(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: texto, model_id: process.env.ELEVENLABS_TTS_MODEL || 'eleven_multilingual_v2' }),
  });
  if (!r.ok) throw new Error(`ElevenLabs TTS ${r.status}: ${await r.text()}`);
  return r.arrayBuffer();
}
