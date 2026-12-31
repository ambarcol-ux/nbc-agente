import { z } from 'zod';
import { json, leer, permiso } from '@/lib/api';

const Id = z.object({ id: z.string().uuid(), negocio_id: z.string().uuid() });

// Aprobar, corregir o borrar preguntas y respuestas de la base de conocimiento
export async function PATCH(req: Request) {
  const b = await leer(req, Id.extend({ respuesta: z.string().max(5000).optional(), aprobada: z.boolean().optional() }));
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { id, negocio_id, respuesta, aprobada } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('preguntas').update({ ...(respuesta !== undefined ? { respuesta } : {}), ...(aprobada !== undefined ? { aprobada } : {}) }).eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
export async function DELETE(req: Request) {
  const b = await leer(req, Id);
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { id, negocio_id } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('preguntas').delete().eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
