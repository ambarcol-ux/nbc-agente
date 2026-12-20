import type { SupabaseClient } from '@supabase/supabase-js';
// Para las páginas de los módulos: trae el cliente del usuario y dice si el módulo está activo.
import { usuario } from './supabase';
import { modulosNegocio } from './api';
import type { Modulo } from './modulos';

export async function guardia(negocioId: string, modulo: Modulo) {
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('id, nombre, plan, sector').eq('id', negocioId).single();
  const modulos = n ? await modulosNegocio(sb, negocioId, n.plan) : new Set<Modulo>();
  return { sb, negocio: n, activo: modulos.has(modulo), modulos };
}

/** Sedes activas del negocio, la principal primero. */
export async function sedesDe(sb: SupabaseClient, negocioId: string) {
  const { data } = await sb.from('sedes').select('id, nombre, principal').eq('negocio_id', negocioId).eq('activa', true).order('principal', { ascending: false }).order('nombre');
  return (data ?? []) as { id: string; nombre: string; principal: boolean }[];
}
