import { json, permiso } from '@/lib/api';

// Solicitudes de soporte con registro de tiempos de respuesta.
export async function POST(req: Request) {
  const { negocio_id, asunto, detalle, critica } = await req.json();
  const p = await permiso(negocio_id);
  if (!p || !asunto?.trim()) return json({ error: 'Datos incompletos' }, 400);
  const { data } = await p.sb.from('tickets').insert({ negocio_id, asunto, detalle, canal: 'panel', prioridad: critica ? 'critica' : 'normal' }).select('id').single();
  return json({ ok: true, id: data?.id });
}

// Cambiar estado (equipo técnico)
export async function PATCH(req: Request) {
  const { id, negocio_id, estado } = await req.json();
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const ahora = new Date().toISOString();
  const { data: t } = await p.sb.from('tickets').select('primera_respuesta_at').eq('id', id).single();
  await p.sb.from('tickets').update({
    estado, ...(t && !t.primera_respuesta_at ? { primera_respuesta_at: ahora } : {}), ...(estado === 'resuelto' ? { resuelto_at: ahora } : {}),
  }).eq('id', id);
  return json({ ok: true });
}
