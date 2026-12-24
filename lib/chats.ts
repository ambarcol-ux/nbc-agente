import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

type Filtros = { t?: string; e?: string };
type Abierto = { id: string; en_humano: boolean; ia_sugerencia: string | null; notas: string | null; fecha_cita: string | null; motivo_humano: string | null };

/** Lista de clientes de "CRM y chats", del mensaje más reciente al más viejo. */
export function consultaContactos(sb: SupabaseClient, negocioId: string, { t, e }: Filtros) {
  let q = sb.from('contactos').select('id, nombre, wa_id, temperatura, etapa, en_humano, origen, anuncio_titulo, canal, ultimo_mensaje_at').eq('negocio_id', negocioId).order('ultimo_mensaje_at', { ascending: false, nullsFirst: false }).limit(200);
  if (t) q = q.eq('temperatura', t);
  if (e) q = q.eq('etapa', e);
  return q;
}

/** Huella de lo que se ve en pantalla: si cambia, hay algo nuevo que mostrar. */
export function huella(contactos: Record<string, unknown>[] | null, abierto: Abierto | null, ultimoMensaje: string | null) {
  const a = abierto && [abierto.id, abierto.en_humano, abierto.ia_sugerencia, abierto.notas, abierto.fecha_cita, abierto.motivo_humano];
  const lista = (contactos ?? []).map((k) => [k.id, k.nombre, k.temperatura, k.etapa, k.en_humano, k.ultimo_mensaje_at]);
  return createHash('sha1').update(JSON.stringify([lista, a, ultimoMensaje])).digest('hex');
}

/** Lee solo lo necesario para calcular la huella actual. */
export async function huellaActual(sb: SupabaseClient, negocioId: string, { c, ...filtros }: Filtros & { c?: string }) {
  const [lista, abierto] = await Promise.all([
    consultaContactos(sb, negocioId, filtros),
    c ? sb.from('contactos').select('id, en_humano, ia_sugerencia, notas, fecha_cita, motivo_humano').eq('id', c).eq('negocio_id', negocioId).maybeSingle() : null,
  ]);
  const ultimo = abierto?.data ? await sb.from('mensajes').select('id').eq('contacto_id', abierto.data.id).order('created_at', { ascending: false }).limit(1).maybeSingle() : null;
  // Un fallo pasajero de la base no puede confundirse con "ya no hay clientes"
  if (lista.error || abierto?.error || ultimo?.error) return null;
  return huella(lista.data, abierto?.data ?? null, ultimo?.data?.id ?? null);
}
