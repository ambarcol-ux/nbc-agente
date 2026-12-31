// WhatsApp Cloud API oficial de Meta.
import crypto from 'node:crypto';
import { abrir } from './cifrado.ts';
import { ErrorVisible } from './errores.ts';
import { cuerpoPlantilla, type NuevaPlantilla, type PlantillaMeta } from './plantillas.ts';

export const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v26.0'}`;

export type Canal = { phoneNumberId: string; token: string };

export async function graph(path: string, token: string, body?: unknown, method = 'POST') {
  const r = await fetch(`${GRAPH()}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${abrir(token)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Meta ${r.status}: ${JSON.stringify(j?.error ?? j)}`), { meta: j?.error });
  return j;
}

export async function enviarTexto(c: Canal, a: string, texto: string) {
  const j = await graph(`${c.phoneNumberId}/messages`, c.token, {
    messaging_product: 'whatsapp', recipient_type: 'individual', to: a, type: 'text', text: { body: texto, preview_url: true },
  });
  return j.messages?.[0]?.id as string | undefined;
}

export async function enviarBotones(c: Canal, a: string, texto: string, botones: { id: string; titulo: string }[]) {
  const j = await graph(`${c.phoneNumberId}/messages`, c.token, {
    messaging_product: 'whatsapp', to: a, type: 'interactive',
    interactive: { type: 'button', body: { text: texto }, action: { buttons: botones.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.titulo.slice(0, 20) } })) } },
  });
  return j.messages?.[0]?.id as string | undefined;
}

export async function enviarPlantilla(c: Canal, a: string, nombre: string, variables: string[], idioma = 'es_CO') {
  const j = await graph(`${c.phoneNumberId}/messages`, c.token, {
    messaging_product: 'whatsapp', to: a, type: 'template',
    template: { name: nombre, language: { code: idioma }, components: variables.length ? [{ type: 'body', parameters: variables.map((t) => ({ type: 'text', text: t })) }] : [] },
  });
  return j.messages?.[0]?.id as string | undefined;
}

/** Sube un audio (ogg/opus o mp3) y lo envía como nota de voz. */
export async function enviarAudio(c: Canal, a: string, audio: ArrayBuffer, mime = 'audio/mpeg') {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mime);
  form.append('file', new Blob([audio], { type: mime }), mime.includes('ogg') ? 'voz.ogg' : 'voz.mp3');
  const r = await fetch(`${GRAPH()}/${c.phoneNumberId}/media`, { method: 'POST', headers: { Authorization: `Bearer ${abrir(c.token)}` }, body: form });
  const up = await r.json();
  if (!r.ok) throw new Error(`Meta media ${r.status}: ${JSON.stringify(up?.error)}`);
  const j = await graph(`${c.phoneNumberId}/messages`, c.token, { messaging_product: 'whatsapp', to: a, type: 'audio', audio: { id: up.id } });
  return j.messages?.[0]?.id as string | undefined;
}

export async function marcarLeido(c: Canal, messageId: string) {
  await graph(`${c.phoneNumberId}/messages`, c.token, { messaging_product: 'whatsapp', status: 'read', message_id: messageId }).catch(() => null);
}

/** Descarga un archivo recibido (nota de voz, imagen, documento). */
export async function descargarMedia(token: string, mediaId: string) {
  const info = await graph(mediaId, token, undefined, 'GET');
  const r = await fetch(info.url, { headers: { Authorization: `Bearer ${abrir(token)}` } });
  if (!r.ok) throw new Error(`No se pudo descargar el archivo (${r.status})`);
  return { datos: await r.arrayBuffer(), mime: info.mime_type as string };
}

/** Verifica la firma X-Hub-Signature-256 del webhook. */
export function firmaValida(cuerpo: string, firma: string | null) {
  const secreto = process.env.META_APP_SECRET;
  if (!secreto || !firma) return false;
  const esperada = 'sha256=' + crypto.createHmac('sha256', secreto).update(cuerpo).digest('hex');
  const a = Buffer.from(esperada), b = Buffer.from(firma);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Con coexistencia Meta no devuelve el id del número: se toma el de la cuenta, si solo hay uno. */
async function unicoNumero(wabaId: string, token: string) {
  const { data } = await graph(`${wabaId}/phone_numbers?fields=id`, token, undefined, 'GET') as { data?: { id: string }[] };
  if (data?.length !== 1) throw new ErrorVisible(data?.length ? 'La cuenta de WhatsApp tiene varios números. Escríbenos a soporte para elegir cuál conectar.' : 'La cuenta de WhatsApp no tiene números.');
  return data[0].id;
}

/** PIN de verificación en dos pasos: distinto para cada número y siempre el mismo, para poder reconectarlo. */
export function pinDe(phoneNumberId: string) {
  const secreto = process.env.IA_CLAVES_SECRETO || process.env.META_APP_SECRET;
  if (!secreto) throw new Error('Falta IA_CLAVES_SECRETO');
  const h = crypto.createHmac('sha256', secreto).update(`pin-whatsapp:${phoneNumberId}`).digest();
  return String(h.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

/** Registro integrado (Embedded Signup): cambia el código por el token del negocio y deja el número listo. */
export async function completarRegistro(code: string, wabaId: string, idNumero: string | undefined, coexistencia: boolean, libre: (phoneNumberId: string) => Promise<boolean>) {
  const q = new URLSearchParams({ client_id: process.env.NEXT_PUBLIC_META_APP_ID!, client_secret: process.env.META_APP_SECRET!, code });
  const r = await fetch(`${GRAPH()}/oauth/access_token?${q}`);
  const tok = await r.json();
  if (!r.ok || !tok.access_token) throw Object.assign(new Error(`No se pudo obtener el token: ${JSON.stringify(tok?.error ?? 'sin detalle')}`), { meta: tok?.error });
  const token = tok.access_token as string;
  const phoneNumberId = idNumero ?? await unicoNumero(wabaId, token);
  if (!(await libre(phoneNumberId))) throw new ErrorVisible('Ese número ya está conectado a otra empresa de la plataforma.');
  // Cada empresa tiene su cuenta de WhatsApp: hay que suscribir la app a cada una para recibir sus mensajes
  await graph(`${wabaId}/subscribed_apps`, token);
  // Con coexistencia el número sigue en la app de WhatsApp Business y no se registra con PIN.
  if (!coexistencia) {
    await graph(`${phoneNumberId}/register`, token, { messaging_product: 'whatsapp', pin: pinDe(phoneNumberId) });
  }
  const tel = await graph(`${phoneNumberId}?fields=display_phone_number,verified_name`, token, undefined, 'GET');
  return { token, phoneNumberId, numero: tel.display_phone_number as string, nombre: tel.verified_name as string };
}

/** Número de prueba de Meta (panel API Setup): ya viene registrado y con su propio token temporal. */
export async function conectarPrueba(wabaId: string, phoneNumberId: string, token: string) {
  const { data } = await graph(`${wabaId}/phone_numbers?fields=id,display_phone_number`, token, undefined, 'GET') as { data?: { id: string; display_phone_number: string }[] };
  const tel = data?.find((n) => n.id === phoneNumberId);
  if (!tel) throw new ErrorVisible('Ese número no pertenece a esa cuenta de WhatsApp. Revisa los dos identificadores.');
  await graph(`${wabaId}/subscribed_apps`, token);
  return tel.display_phone_number;
}

/** Lista desplegable (hasta 10 opciones), para horarios. */
export async function enviarLista(c: Canal, a: string, texto: string, boton: string, filas: { id: string; titulo: string }[]) {
  const j = await graph(`${c.phoneNumberId}/messages`, c.token, {
    messaging_product: 'whatsapp', to: a, type: 'interactive',
    interactive: { type: 'list', body: { text: texto }, action: { button: boton.slice(0, 20), sections: [{ title: 'Opciones', rows: filas.slice(0, 10).map((f) => ({ id: f.id, title: f.titulo.slice(0, 24) })) }] } },
  });
  return j.messages?.[0]?.id as string | undefined;
}

/** Crea una plantilla en la cuenta de WhatsApp de la empresa. Meta la deja en revisión. */
export async function crearPlantilla(wabaId: string, token: string, p: NuevaPlantilla) {
  return await graph(`${wabaId}/message_templates`, token, cuerpoPlantilla(p)) as { id: string; status: string; category: string };
}

/** Plantillas de la cuenta con su estado actual en Meta. */
export async function listarPlantillas(wabaId: string, token: string) {
  const todas: PlantillaMeta[] = [];
  let despues = '';
  for (let i = 0; i < 10; i++) {
    const j = await graph(`${wabaId}/message_templates?fields=id,name,language,status,category,components&limit=100${despues}`, token, undefined, 'GET') as { data?: PlantillaMeta[]; paging?: { next?: string; cursors?: { after?: string } } };
    todas.push(...(j.data ?? []));
    if (!j.paging?.next || !j.paging.cursors?.after) break;
    despues = `&after=${encodeURIComponent(j.paging.cursors.after)}`;
  }
  return todas;
}
