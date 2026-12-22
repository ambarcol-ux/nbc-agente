import { json, permiso } from '@/lib/api';
import { pendientesIguales } from '@/lib/agente';
import { claudeDe } from '@/lib/claude';
import { admin } from '@/lib/supabase';

// El negocio contesta lo que el agente no supo: desde ahí el agente lo sabe.
export async function POST(req: Request) {
  const { id, negocio_id, respuesta } = await req.json();
  const p = await permiso(negocio_id);
  if (!p || !respuesta?.trim()) return json({ error: 'Datos incompletos' }, 400);
  const { data: q } = await p.sb.from('sin_respuesta').update({ respuesta, resuelta_at: new Date().toISOString() }).eq('id', id).eq('negocio_id', negocio_id).select('pregunta').single();
  if (!q) return json({ ok: true, resueltas: 0 });
  await p.sb.from('preguntas').insert({ negocio_id, pregunta: q.pregunta, respuesta, origen: 'aprendida', aprobada: true });
  // Las pendientes que piden lo mismo quedan resueltas con la misma respuesta: el dueño contesta cada tema una vez
  const { data: pend } = await p.sb.from('sin_respuesta').select('id, pregunta').eq('negocio_id', negocio_id).is('resuelta_at', null).limit(200);
  const iguales = pend?.length ? await claudeDe(admin(), p.negocio.id).then((c) => pendientesIguales(c, q.pregunta, respuesta, pend)).catch(() => []) : [];
  if (iguales.length) await p.sb.from('sin_respuesta').update({ respuesta, resuelta_at: new Date().toISOString() }).in('id', iguales);
  return json({ ok: true, resueltas: iguales.length });
}
