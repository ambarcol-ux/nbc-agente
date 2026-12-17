import { json, permiso } from '@/lib/api';

// Aprobar, corregir o borrar preguntas y respuestas de la base de conocimiento
export async function PATCH(req: Request) {
  const { id, negocio_id, respuesta, aprobada } = await req.json();
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('preguntas').update({ ...(respuesta !== undefined ? { respuesta } : {}), ...(aprobada !== undefined ? { aprobada } : {}) }).eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
export async function DELETE(req: Request) {
  const { id, negocio_id } = await req.json();
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('preguntas').delete().eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
