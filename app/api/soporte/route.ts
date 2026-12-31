import { z } from 'zod';
import { json, leer, permiso } from '@/lib/api';
import { sesion } from '@/lib/supabase';

// Solicitudes de soporte con registro de tiempos de respuesta.
export async function POST(req: Request) {
  const b = await leer(req, z.object({ negocio_id: z.string().uuid(), asunto: z.string().trim().min(1), detalle: z.string().nullish(), critica: z.boolean().optional() }));
  if (!b) return json({ error: 'Datos incompletos' }, 400);
  const { negocio_id, asunto, detalle, critica } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const { data } = await p.sb.from('tickets').insert({ negocio_id, asunto: asunto.slice(0, 200), detalle: detalle?.slice(0, 5000) ?? null, canal: 'panel', prioridad: critica ? 'critica' : 'normal' }).select('id').single();
  return json({ ok: true, id: data?.id });
}

// Cambiar estado (equipo técnico)
export async function PATCH(req: Request) {
  const b = await leer(req, z.object({ id: z.string().uuid(), negocio_id: z.string().uuid(), estado: z.enum(['abierto', 'en_proceso', 'resuelto']) }));
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { id, negocio_id, estado } = b;
  const p = await permiso(negocio_id);
  // Solo el equipo de NBC cambia el estado de una solicitud
  const s = await sesion();
  if (!p || !s?.esAdmin) return json({ error: 'Sin permiso' }, 403);
  const ahora = new Date().toISOString();
  const { data: t } = await p.sb.from('tickets').select('primera_respuesta_at').eq('id', id).eq('negocio_id', negocio_id).single();
  if (!t) return json({ error: 'Solicitud no encontrada' }, 404);
  await p.sb.from('tickets').update({
    estado, ...(!t.primera_respuesta_at ? { primera_respuesta_at: ahora } : {}), ...(estado === 'resuelto' ? { resuelto_at: ahora } : {}),
  }).eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
