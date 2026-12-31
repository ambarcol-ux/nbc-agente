import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { usuario, usuarioVigente } from './supabase';
import { modulosDe, type Modulo } from './modulos';
import type { Plan } from './planes';

export const json = (d: unknown, status = 200) => NextResponse.json(d, { status });

/** Confirma que quien llama puede ver el negocio (lo decide RLS). */
export async function permiso(negocioId: string | null | undefined) {
  if (!negocioId) return null;
  const sb = await usuario();
  const { data } = await sb.from('negocios').select('id, nombre, plan, agencia_id, estado').eq('id', negocioId).maybeSingle();
  const uid = data && await usuarioVigente(sb);
  return data && uid ? { sb, negocio: data, uid } : null;
}

/** Permiso para lo que solo cambia el dueño: conexiones, llaves de pago y de facturación. También entra el equipo de la agencia. */
export async function permisoDueno(negocioId: string | null | undefined) {
  const p = await permiso(negocioId);
  if (!p) return null;
  const { data } = await p.sb.from('miembros').select('rol, negocio_id, agencia_id').eq('user_id', p.uid);
  return (data ?? []).some((m) => (m.rol === 'dueno' && m.negocio_id === p.negocio.id) || (m.rol === 'admin_agencia' && m.agencia_id === p.negocio.agencia_id)) ? p : null;
}
export const SOLO_DUENO = 'Solo el dueño del negocio puede cambiar las conexiones.';

/** Cuerpo JSON revisado con el esquema. null si no es JSON o le falta algo. */
export async function leer<T extends z.ZodType>(req: Request, esquema: T): Promise<z.output<T> | null> {
  const r = esquema.safeParse(await req.json().catch(() => null));
  return r.success ? r.data : null;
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
