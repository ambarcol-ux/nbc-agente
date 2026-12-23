// TikTok Business Messaging API: permiso de la cuenta, envío de mensajes y firma de los avisos.
// Documentación: https://business-api.tiktok.com/portal/docs/business-messaging-api/v1.3
import crypto from 'node:crypto';

const API = 'https://business-api.tiktok.com/open_api/v1.3';
const PERMISOS_MENSAJES = ['message.list.read', 'message.list.send', 'message.list.manage'];
const PERMISOS = ['user.info.basic', 'user.info.username', 'user.info.profile', 'user.account.type', ...PERMISOS_MENSAJES];

/** Sin las claves de la app (llegan con la aprobación de TikTok) la conexión queda apagada. */
export const tiktokListo = () => !!process.env.TIKTOK_APP_ID && !!process.env.TIKTOK_APP_SECRET;

export const sitioTiktok = () => (process.env.NEXT_PUBLIC_SITIO_URL ?? '').replace(/\/+$/, '');
/** TikTok exige que termine en "/" y que sea idéntica a la registrada en su portal. */
export const regresoTiktok = () => `${sitioTiktok()}/api/tiktok/callback/`;

async function api<T>(ruta: string, { token, cuerpo }: { token?: string; cuerpo?: unknown }): Promise<T> {
  const r = await fetch(`${API}${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { ...(token ? { 'Access-Token': token } : {}), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({})) as { code?: number; message?: string; data?: T };
  // TikTok responde 200 también cuando falla: el resultado real viene en "code"
  if (!r.ok || j.code !== 0) throw Object.assign(new Error(`TikTok ${j.code ?? r.status}: ${j.message ?? 'sin detalle'}`), { tiktok: j.code });
  return j.data as T;
}

const app = () => ({ client_id: process.env.TIKTOK_APP_ID, client_secret: process.env.TIKTOK_APP_SECRET });

// ---------- Permiso de la cuenta ----------
export type Claves = { businessId: string; acceso: string; renovacion: string; accesoVence: string; renovacionVence: string; permisos: string[] };
type Token = { access_token: string; refresh_token: string; expires_in: number; refresh_token_expires_in: number; open_id: string; scope?: string };
const enSegundos = (s: number) => new Date(Date.now() + s * 1000).toISOString();
const claves = (t: Token): Claves => ({ businessId: t.open_id, acceso: t.access_token, renovacion: t.refresh_token, accesoVence: enSegundos(t.expires_in), renovacionVence: enSegundos(t.refresh_token_expires_in), permisos: (t.scope ?? '').split(',') });

export function urlPermiso(estado: string) {
  // disable_auto_auth: sin esto, quien ya autorizó antes vuelve sin el código y no se puede reconectar
  return `https://www.tiktok.com/v2/auth/authorize?${new URLSearchParams({ client_key: process.env.TIKTOK_APP_ID!, response_type: 'code', scope: PERMISOS.join(','), redirect_uri: regresoTiktok(), state: estado, disable_auto_auth: '1' })}`;
}
export const canjearCodigo = async (codigo: string) => claves(await api<Token>('/tt_user/oauth2/token/', { cuerpo: { ...app(), grant_type: 'authorization_code', auth_code: codigo, redirect_uri: regresoTiktok() } }));
export const renovarClaves = async (renovacion: string) => claves(await api<Token>('/tt_user/oauth2/refresh_token/', { cuerpo: { ...app(), grant_type: 'refresh_token', refresh_token: renovacion } }));
export const revocarClave = (acceso: string) => api('/tt_user/oauth2/revoke/', { cuerpo: { ...app(), access_token: acceso } });
export const faltanPermisos = (c: Claves) => PERMISOS_MENSAJES.some((p) => !c.permisos.includes(p));

export const perfilCuenta = (businessId: string, acceso: string) =>
  api<{ username?: string; has_advanced_access?: boolean }>(`/business/get/?${new URLSearchParams({ business_id: businessId, fields: JSON.stringify(['username', 'has_advanced_access']) })}`, { token: acceso });

/** Dirección de los avisos. Es una sola para toda la app, así que repetirlo en cada conexión no cambia nada. */
export const activarAvisos = () => api('/business/webhook/update/', { cuerpo: { app_id: process.env.TIKTOK_APP_ID, secret: process.env.TIKTOK_APP_SECRET, event_type: 'DIRECT_MESSAGE', callback_url: `${sitioTiktok()}/api/tiktok/webhook` } });

// ---------- Envío ----------
type Boton = { id: string; titulo: string };
const TITULO = 40; // largo máximo de la pregunta de una tarjeta
const ID = 40;
export const MAX_BOTONES = 3;

/** Los ids de TikTok llegan a 40 letras: en los horarios se acorta la hora y, si aún no cabe, el servicio por palabras. */
export function idCorto(id: string) {
  const s = id.replace(/:00\.000Z/, 'Z');
  if (s.length <= ID) return s;
  const corte = s.slice(0, ID + 1), espacio = corte.lastIndexOf(' ');
  return espacio > corte.lastIndexOf('|') ? corte.slice(0, espacio) : s.slice(0, ID);
}

async function enviar(businessId: string, acceso: string, conversacion: string, mensaje: object) {
  const d = await api<{ message?: { message_id?: string } }>('/business/message/send/', { token: acceso, cuerpo: { business_id: businessId, recipient_type: 'CONVERSATION', recipient: conversacion, ...mensaje } });
  return d?.message?.message_id || undefined;
}
export const enviarTexto = (businessId: string, acceso: string, conversacion: string, texto: string) =>
  enviar(businessId, acceso, conversacion, { message_type: 'TEXT', text: { body: texto.slice(0, 6000) } });

/** Tarjeta con botones. La pregunta solo admite 40 letras: si el texto es más largo, va antes como mensaje aparte. */
export async function enviarBotones(businessId: string, acceso: string, conversacion: string, texto: string, botones: Boton[]) {
  const largo = texto.length > TITULO;
  if (largo) await enviarTexto(businessId, acceso, conversacion, texto);
  return enviar(businessId, acceso, conversacion, { message_type: 'TEMPLATE', template: {
    type: 'QA_BUTTON_CARD', title: largo ? 'Elige una opción:' : texto,
    buttons: botones.slice(0, MAX_BOTONES).map((b) => ({ type: 'REPLY', title: b.titulo.slice(0, 20), id: idCorto(b.id) })),
  } });
}

// ---------- Avisos (webhook) ----------
/** Firma "t=<segundos>,s=<hmac>". Se admiten 5 minutos de diferencia: un aviso repetido no se procesa dos veces. */
export function firmaTiktok(cuerpo: string, firma: string | null, ahora = Date.now()) {
  const secreto = process.env.TIKTOK_APP_SECRET;
  if (!secreto || !firma) return false;
  const p = Object.fromEntries(firma.split(',').map((x) => x.trim().split('=')));
  if (!/^\d+$/.test(p.t ?? '') || !p.s || Math.abs(ahora / 1000 - Number(p.t)) > 300) return false;
  const a = Buffer.from(crypto.createHmac('sha256', secreto).update(`${p.t}.${cuerpo}`).digest('hex')), b = Buffer.from(p.s);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export type Aviso = { event: string; user_openid: string; content: string };
type Contenido = {
  type: string; message_id: string; conversation_id: string; from?: string; from_user?: { id: string };
  text?: { body: string }; image?: { media_id: string }; share_post?: { embed_url?: string };
  reply_source_payload?: { reply_source_unique_id?: string }; message_tag?: { source?: string };
};
export type MensajeTiktok = { businessId: string; conversacion: string; id: string; tipo: 'texto' | 'imagen'; texto: string; boton?: string; perfil?: string; mediaId?: string; propio: boolean };

const SIN_TEXTO: Record<string, string> = { image: '(envió una imagen)', video: '(envió un video)', sticker: '(envió un sticker)', emoji: '(envió un emoji)' };

/** Pasa el aviso a un mensaje. Devuelve null en lo que no es un mensaje nuevo: leídos, reacciones, respuestas automáticas y lo que envió TuChat. */
export function leerAviso(a: Aviso): MensajeTiktok | null {
  if (a.event !== 'im_receive_msg' && a.event !== 'im_send_msg') return null;
  const c = JSON.parse(a.content) as Contenido;
  const propio = a.event === 'im_send_msg';
  // De lo enviado por el negocio solo interesa lo que escribió una persona desde TikTok
  if (propio && !['APP', 'WEB'].includes(c.message_tag?.source ?? '')) return null;
  if (!propio && c.from_user?.id === a.user_openid) return null;
  const texto = c.type === 'text' ? c.text?.body : c.type === 'share_post' ? `(compartió una publicación de TikTok) ${c.share_post?.embed_url ?? ''}`.trim() : SIN_TEXTO[c.type];
  if (!texto || !c.message_id || !c.conversation_id) return null;
  return { businessId: a.user_openid, conversacion: c.conversation_id, id: c.message_id, tipo: c.type === 'image' ? 'imagen' : 'texto', texto,
    boton: c.reply_source_payload?.reply_source_unique_id || undefined, perfil: !propio && c.from ? `@${c.from}` : undefined, mediaId: c.image?.media_id, propio };
}
