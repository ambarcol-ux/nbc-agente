// Cliente de Claude por negocio: usa la clave propia del cliente si la puso; si no, la de NBC.
import Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import { descifrar } from './cifrado';

let deNbc: Anthropic | null = null;
export const claudeNbc = () => (deNbc ??= new Anthropic());

export const MODELOS = {
  rapido: process.env.AGENTE_MODELO || 'claude-haiku-5-5',
  avanzado: process.env.AGENTE_MODELO_AVANZADO || 'claude-sonnet-5-5',
} as const;

/** Lee la clave cifrada con permisos de servidor. Devuelve el cliente y si es propia. */
export async function claudeDe(sb: SupabaseClient, negocioId: string) {
  const { data } = await sb.from('negocios').select('anthropic_clave').eq('id', negocioId).maybeSingle();
  if (data?.anthropic_clave) {
    try { return { cliente: new Anthropic({ apiKey: descifrar(data.anthropic_clave) }), propia: true }; }
    catch (e) { console.error('[claude] clave ilegible', (e as Error).message); }
  }
  return { cliente: claudeNbc(), propia: false };
}

/** Prueba una clave con una llamada mínima. */
export async function probarClave(clave: string) {
  try {
    await new Anthropic({ apiKey: clave, maxRetries: 0 }).messages.create({ model: MODELOS.rapido, max_tokens: 5, messages: [{ role: 'user', content: 'Di ok' }] });
    return { ok: true as const };
  } catch (e) {
    const err = e as { status?: number; message?: string };
    if (err.status === 401) return { ok: false as const, error: 'La clave no es válida. Cópiala de nuevo desde console.anthropic.com.' };
    if (/credit balance|billing|purchase credits/i.test(err.message ?? '')) return { ok: false as const, error: 'La clave es válida pero la cuenta no tiene saldo. Recarga créditos en console.anthropic.com.' };
    return { ok: false as const, error: `No se pudo probar la clave: ${(err.message ?? '').slice(0, 160)}` };
  }
}
