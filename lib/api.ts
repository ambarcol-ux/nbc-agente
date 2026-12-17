import { NextResponse } from 'next/server';
import { usuario } from './supabase';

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
