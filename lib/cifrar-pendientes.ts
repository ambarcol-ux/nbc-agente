// Cifra los tokens y llaves que se guardaron antes de que se cifraran al escribirlos. Lo corre la tarea diaria; cuando no queda ninguno no hace nada.
import type { SupabaseClient } from '@supabase/supabase-js';
import { cifrar, estaCifrado } from './cifrado.ts';

const COLUMNAS: [tabla: string, id: string, columnas: string[]][] = [
  ['negocios', 'id', ['wa_token', 'page_token', 'google_refresh_token', 'pasarela_llave', 'pasarela_secreto', 'meta_ads_token']],
  ['siigo_config', 'negocio_id', ['llave']],
];

export async function cifrarPendientes(sb: SupabaseClient) {
  let cifrados = 0;
  for (const [tabla, id, columnas] of COLUMNAS) for (const c of columnas) {
    const { data, error } = await sb.from(tabla).select(`${id}, ${c}`).not(c, 'is', null).not(c, 'like', 'v1.%');
    if (error) { console.error('[cifrar]', tabla, c, error.message); continue; }
    for (const f of (data ?? []) as unknown as Record<string, string>[]) {
      if (!f[c] || estaCifrado(f[c])) continue;
      // El filtro evita pisar un token nuevo que se haya guardado (ya cifrado) mientras tanto
      const { error: e } = await sb.from(tabla).update({ [c]: cifrar(f[c]) }).eq(id, f[id]).not(c, 'like', 'v1.%');
      if (e) console.error('[cifrar]', tabla, c, e.message); else cifrados++;
    }
  }
  return cifrados;
}
