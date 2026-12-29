import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { usuario } from './supabase';
import { modulosDe, type Modulo } from './modulos';
import type { Plan } from './planes';

export const json = (d: unknown, status = 200) => NextResponse.json(d, { status });

/** Confirma que quien llama puede ver el negocio (lo decide RLS). */
export async function permiso(negocioId: string | null | undefined) {
  if (!negocioId) return null;
  const sb = await usuario();
  const { data } = await sb.from('negocios').select('id, nombre, plan, agencia_id, estado').eq('id', negocioId).maybeSingle();
  return data ? { sb, negocio: data } : null;
}

export function cronValido(req: Request) {
  const s = process.env.CRON_SECRET;
  return !!s && req.headers.get('authorization') === `Bearer ${s}`;
}

/** Módulos que el negocio puede usar (los del plan y los activados por NBC). */
export async function modulosNegocio(sb: SupabaseClient, negocioId: string, plan: string) {
  const { data } = await sb.from('negocio_modulos').select('modulo, activo, precio_mensual, precio_implementacion').eq('negocio_id', negocioId);
  return modulosDe(plan as Plan, data ?? []);
}

/** Permiso sobre el negocio y el módulo activo. Lo usan las acciones de cada módulo. */
export async function conModulo(negocioId: string | null | undefined, modulo: Modulo) {
  const p = await permiso(negocioId);
  if (!p) return null;
  const mods = await modulosNegocio(p.sb, p.negocio.id, p.negocio.plan);
  return mods.has(modulo) ? { ...p, modulos: mods } : null;
}

/** Siguiente consecutivo del negocio (contratos, compras, órdenes de trabajo, ventas de lotes). */
export async function siguienteNumero(sb: SupabaseClient, tabla: 'contratos' | 'compras' | 'ordenes_trabajo' | 'ventas_lote' | 'alquileres', negocioId: string) {
  const { data } = await sb.from(tabla).select('numero').eq('negocio_id', negocioId).order('numero', { ascending: false }).limit(1).maybeSingle();
  return Number(data?.numero ?? 0) + 1;
}
