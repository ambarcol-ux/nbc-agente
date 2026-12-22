// Cliente de Claude por negocio: cada empresa usa solo su propia clave de Anthropic. No hay clave compartida.
import Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import { descifrar } from './cifrado.ts';
import { SIN_SALDO } from './consumo-ia.ts';

/** La empresa no tiene clave de Anthropic (o la guardada no se puede leer): la IA no funciona hasta que la ponga. */
export class SinClave extends Error {
  constructor() { super('Falta la clave de Anthropic de esta empresa. Ponla en el panel, en "Inteligencia artificial".'); this.name = 'SinClave'; }
}

export const MODELOS = {
  rapido: process.env.AGENTE_MODELO || 'claude-haiku-5-5',
  avanzado: process.env.AGENTE_MODELO_AVANZADO || 'claude-sonnet-5-5',
} as const;

/** Cliente con la clave de la empresa. `sb` debe tener permisos de servidor. Sin clave lanza SinClave: nunca usa la de otro. */
export async function claudeDe(sb: SupabaseClient, negocioId: string): Promise<Anthropic> {
  const { data } = await sb.from('negocios').select('anthropic_clave').eq('id', negocioId).maybeSingle();
  if (data?.anthropic_clave) {
    try { return new Anthropic({ apiKey: descifrar(data.anthropic_clave) }); }
    catch (e) { console.error('[claude] clave ilegible', (e as Error).message); }
  }
  throw new SinClave();
}

/** Problemas de la clave o la cuenta de la empresa, en palabras para el dueño. null si el fallo es otro. */
export function problemaDeClave(e: unknown): string | null {
  const err = e as { status?: number; message?: string };
  if (e instanceof SinClave) return e.message;
  if (err?.status === 401) return 'Anthropic rechazó la clave de esta empresa. Pon una nueva en el panel, en "Inteligencia artificial".';
  if (SIN_SALDO.test(err?.message ?? '')) return 'La cuenta de Anthropic de esta empresa no tiene saldo. Recárgala en console.anthropic.com.';
  return null;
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
