// Aliados y referidos: códigos de descuento, clientes referidos y comisiones.
import type { SupabaseClient } from '@supabase/supabase-js';

/** Normaliza un código para compararlo (sin tildes, espacios ni mayúsculas). */
export const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Busca en el texto un código de aliado entero (no un pedazo de otra palabra). */
export function buscarCodigo(texto: string, codigos: string[]) {
  const palabras = new Set(texto.split(/[\s,.;:!?¡¿()"']+/).map(normalizar).filter(Boolean));
  return codigos.find((c) => palabras.has(normalizar(c))) ?? null;
}

export async function detectarCodigo(sb: SupabaseClient, negocioId: string, texto: string) {
  const { data } = await sb.from('aliados').select('id, codigo, descuento_pct').eq('negocio_id', negocioId).eq('activo', true);
  const c = buscarCodigo(texto, (data ?? []).map((a) => a.codigo));
  return c ? (data ?? []).find((a) => a.codigo === c)! : null;
}

export async function registrarReferido(sb: SupabaseClient, negocioId: string, aliadoId: string, contactoId: string, cliente: string | null) {
  await sb.from('contactos').update({ aliado_id: aliadoId }).eq('id', contactoId);
  await sb.from('referidos_aliado').insert({ negocio_id: negocioId, aliado_id: aliadoId, contacto_id: contactoId, cliente });
}

export const comision = (valor: number, pct: number) => Math.round(valor * pct / 100);
