// Comentarios de Instagram: se leen de Meta cada vez, no se guardan en la base de datos.
import { graph } from './whatsapp.ts';

export type Comentario = { id: string; text: string; username?: string; timestamp: string; hidden?: boolean; replies?: { data: Comentario[] } };
export type Publicacion = { id: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp: string; comments_count?: number };

/** Últimas publicaciones de la cuenta, con su nombre de usuario. */
export async function publicaciones(igId: string, token: string) {
  const j = await graph(`${igId}?fields=username,media.limit(24){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,comments_count}`, token, undefined, 'GET') as { username?: string; media?: { data?: Publicacion[] } };
  return { usuario: j.username ?? '', lista: j.media?.data ?? [] };
}

/** Los 50 comentarios más recientes de una publicación, con sus respuestas. */
export async function comentarios(mediaId: string, token: string) {
  const j = await graph(`${mediaId}/comments?fields=id,text,username,timestamp,hidden,replies{id,text,username,timestamp,hidden}&limit=50`, token, undefined, 'GET') as { data?: Comentario[] };
  return j.data ?? [];
}

export const responderComentario = (id: string, token: string, texto: string) => graph(`${id}/replies`, token, { message: texto });
export const ocultarComentario = (id: string, token: string, ocultar: boolean) => graph(`${id}?hide=${ocultar}`, token);
export const borrarComentario = (id: string, token: string) => graph(id, token, undefined, 'DELETE');

/** Mensaje privado a quien comentó. Meta deja uno solo por comentario, hasta 7 días después. */
export async function mensajePrivado(paginaId: string, token: string, comentarioId: string, texto: string) {
  return await graph(`${paginaId}/messages`, token, { recipient: { comment_id: comentarioId }, message: { text: texto } }) as { recipient_id?: string; message_id?: string };
}

export const DIAS_PRIVADO = 7;
export const permitePrivado = (fecha: string, ahora = Date.now()) => ahora - Date.parse(fecha) < DIAS_PRIVADO * 864e5;

/** Error de Meta en palabras del cliente. */
export function errorInstagram(e: unknown) {
  const m = (e as { meta?: { code?: number; error_user_msg?: string; message?: string } })?.meta;
  if (m?.code === 190) return 'La conexión con Instagram venció. Vuelve a conectarla en Integraciones.';
  if (m?.code === 10 || (m?.code && m.code >= 200 && m.code < 300)) return `Meta no dio permiso para esto. Vuelve a conectar Instagram en Integraciones y deja activados todos los permisos. Detalle: ${m.message ?? ''}`.trim();
  if (m?.code === 4 || m?.code === 17 || m?.code === 32) return 'Meta recibió muchas solicitudes. Espera unos minutos e intenta de nuevo.';
  if (m) return `Meta respondió: ${m.error_user_msg || m.message || 'error sin detalle'}`;
  return 'No se pudo hablar con Meta. Intenta de nuevo.';
}
