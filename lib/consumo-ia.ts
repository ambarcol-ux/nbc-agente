// Costo de cada llamada a Claude (tomado del ERP Ámbar: lib/ai-usage.ts).
/** USD por millón de tokens. Escritura de caché: 1,25× entrada (5 min) o 2× (1 h). */
const PRECIOS: Record<string, { in: number; out: number; read: number }> = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50, read: 0.01 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.10 },
  'claude-opus-5-5': { in: 4, out: 20, read: 0.20 },
};
export type Uso = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_1h_input_tokens?: number | null } | null };

export function costoUsd(modelo: string, u: Uso) {
  const base = PRECIOS[modelo] ?? PRECIOS['claude-haiku-5-5'];
  // Haiku 5.5 cobra 5× cuando el prompt pasa de 100k tokens
  const prompt = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const f = modelo === 'claude-haiku-5-5' && prompt > 100_000 ? 5 : 1;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0, w5m = (u.cache_creation_input_tokens ?? 0) - w1h;
  return ((u.input_tokens ?? 0) * base.in * f + (u.output_tokens ?? 0) * base.out * f + (u.cache_read_input_tokens ?? 0) * base.read * f
    + Math.max(0, w5m) * base.in * f * 1.25 + w1h * base.in * f * 2) / 1e6;
}

export const SIN_SALDO = /credit balance|billing|insufficient.*credit|purchase credits/i;
