import { admin } from '@/lib/supabase';
import { z } from 'zod';
import { json, leer, permiso } from '@/lib/api';
import { problemaDeClave } from '@/lib/claude';
import { frenar } from '@/lib/limites';
import { contextoAgente, preguntasDePrueba, responder } from '@/lib/agente';

export const maxDuration = 300;

// Genera las 20 preguntas de prueba y la respuesta del agente a cada una, para aprobarlas antes de activar.
export async function POST(req: Request) {
  const b = await leer(req, z.object({ negocio_id: z.string().uuid() }));
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { negocio_id } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const alto = await frenar(req, p.uid, 'ia_pesada');
  if (alto) return alto;
  const filas: { negocio_id: string; pregunta: string; respuesta_agente: string }[] = [];
  try {
    const ctx = await contextoAgente(p.sb, negocio_id);
    for (const pregunta of await preguntasDePrueba(ctx)) {
      const { salida: o } = await responder(ctx, [{ rol: 'cliente', texto: pregunta }]);
      const extra = o ? [o.atender_persona && `[Pasa a una persona: ${o.motivo}]`, o.falta_informacion && `[Le falta: ${o.falta_informacion}]`, o.temperatura && `[${o.temperatura}]`].filter(Boolean).join(' ') : '[Sin respuesta]';
      filas.push({ negocio_id, pregunta, respuesta_agente: [o?.respuesta, extra].filter(Boolean).join('\n') });
    }
  } catch (e) {
    console.error('[pruebas]', negocio_id, (e as Error).message);
    return json({ error: problemaDeClave(e) ?? 'La IA no respondió. Intenta de nuevo.' }, 502);
  }
  await p.sb.from('pruebas').delete().eq('negocio_id', negocio_id).is('aprobada', null);
  await p.sb.from('pruebas').insert(filas);
  if (p.negocio.estado === 'configuracion') await admin().from('negocios').update({ estado: 'pruebas' }).eq('id', negocio_id);
  return json({ ok: true, total: filas.length });
}

// Aprobar o comentar una prueba
export async function PATCH(req: Request) {
  const b = await leer(req, z.object({ id: z.string().uuid(), negocio_id: z.string().uuid(), aprobada: z.boolean(), comentario: z.string().max(5000).optional(), respuesta: z.string().max(5000).optional() }));
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { id, negocio_id, aprobada, comentario, respuesta } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('pruebas').update({ aprobada, comentario: comentario ?? respuesta ?? null }).eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
