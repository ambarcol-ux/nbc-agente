import { z } from 'zod';
import { json, leer, permiso } from '@/lib/api';
import { pendientesIguales } from '@/lib/agente';
import { claudeDe } from '@/lib/claude';
import { puedeUsar } from '@/lib/limites';
import { admin } from '@/lib/supabase';

// El negocio contesta lo que el agente no supo: desde ahí el agente lo sabe.
export async function POST(req: Request) {
  const b = await leer(req, z.object({ id: z.string().uuid(), negocio_id: z.string().uuid(), respuesta: z.string().max(5000).refine((t) => !!t.trim()) }));
  if (!b) return json({ error: 'Datos incompletos' }, 400);
  const { id, negocio_id, respuesta } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const { data: q } = await p.sb.from('sin_respuesta').update({ respuesta, resuelta_at: new Date().toISOString() }).eq('id', id).eq('negocio_id', negocio_id).select('pregunta').single();
  if (!q) return json({ ok: true, resueltas: 0 });
  await p.sb.from('preguntas').insert({ negocio_id, pregunta: q.pregunta, respuesta, origen: 'aprendida', aprobada: true });
  // Las pendientes que piden lo mismo quedan resueltas con la misma respuesta: el dueño contesta cada tema una vez
  const { data: pend } = await p.sb.from('sin_respuesta').select('id, pregunta').eq('negocio_id', negocio_id).is('resuelta_at', null).limit(200);
  // Pasado el límite de IA la respuesta igual se guarda; solo se omite buscar las parecidas
  const iguales = pend?.length && await puedeUsar(req.headers, p.uid, 'ia', 'ia_dia') ? await claudeDe(admin(), p.negocio.id).then((c) => pendientesIguales(c, q.pregunta, respuesta, pend)).catch(() => []) : [];
  if (iguales.length) await p.sb.from('sin_respuesta').update({ respuesta, resuelta_at: new Date().toISOString() }).in('id', iguales);
  return json({ ok: true, resueltas: iguales.length });
}
