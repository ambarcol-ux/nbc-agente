import { admin } from '@/lib/supabase';
import { json, permiso } from '@/lib/api';
import { contextoAgente, preguntasDePrueba, responder } from '@/lib/agente';

export const maxDuration = 300;

// Genera las 20 preguntas de prueba y la respuesta del agente a cada una, para aprobarlas antes de activar.
export async function POST(req: Request) {
  const { negocio_id } = await req.json();
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const ctx = await contextoAgente(p.sb, negocio_id);
  const preguntas = await preguntasDePrueba(ctx);
  const filas = [];
  for (const pregunta of preguntas) {
    const { salida: o } = await responder(ctx, [{ rol: 'cliente', texto: pregunta }]);
    const extra = o ? [o.atender_persona && `[Pasa a una persona: ${o.motivo}]`, o.falta_informacion && `[Le falta: ${o.falta_informacion}]`, o.temperatura && `[${o.temperatura}]`].filter(Boolean).join(' ') : '[Sin respuesta]';
    filas.push({ negocio_id, pregunta, respuesta_agente: [o?.respuesta, extra].filter(Boolean).join('\n') });
  }
  await p.sb.from('pruebas').delete().eq('negocio_id', negocio_id).is('aprobada', null);
  await p.sb.from('pruebas').insert(filas);
  if (p.negocio.estado === 'configuracion') await admin().from('negocios').update({ estado: 'pruebas' }).eq('id', negocio_id);
  return json({ ok: true, total: filas.length });
}

// Aprobar o comentar una prueba
export async function PATCH(req: Request) {
  const { id, negocio_id, aprobada, comentario, respuesta } = await req.json();
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('pruebas').update({ aprobada, comentario: comentario ?? respuesta ?? null }).eq('id', id).eq('negocio_id', negocio_id);
  return json({ ok: true });
}
