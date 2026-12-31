import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { conModulo, json } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { DEMO } from '@/lib/demo';
import { frenar } from '@/lib/limites';
import { claudeDe, problemaDeClave } from '@/lib/claude';
import { respuestaDemo } from '@/lib/asistente-consultas';
import { datosJefe, preguntarJefe } from '@/lib/asistente-jefe';

export const maxDuration = 60;

const Cuerpo = z.object({ negocio_id: z.string().uuid(), historial: z.array(z.object({ rol: z.enum(['jefe', 'asistente']), texto: z.string().trim().min(1).max(4000) })).min(1).max(20) })
  .refine((d) => d.historial[0]?.rol === 'jefe' && d.historial.at(-1)?.rol === 'jefe');

export async function POST(req: Request) {
  const b = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!b.success) return json({ error: 'Escribe tu pregunta de nuevo.' }, 400);
  const p = await conModulo(b.data.negocio_id, 'lotes');
  if (!p) return json({ error: 'No tienes acceso a este asistente.' }, 403);
  const alto = await frenar(req, p.uid, 'ia', 'ia_dia');
  if (alto) return alto;
  const { historial } = b.data;
  try {
    if (DEMO) return json({ respuesta: respuestaDemo(await datosJefe(p.sb, p.negocio.id), historial[historial.length - 1].texto) });
    const r = await preguntarJefe(p.negocio.nombre, () => datosJefe(p.sb, p.negocio.id), historial, await claudeDe(admin(), p.negocio.id));
    await admin().from('consumo').insert({ negocio_id: p.negocio.id, tipo: 'ia_usd', cantidad: r.costo });
    return json({ respuesta: r.respuesta });
  } catch (e) {
    console.error('[asistente]', e);
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Hay muchas consultas a la vez. Intenta en un minuto.' }, 503);
    const clave = problemaDeClave(e);
    if (clave) return json({ error: clave }, 503);
    return json({ error: 'No pude consultar en este momento. Intenta de nuevo.' }, 503);
  }
}
