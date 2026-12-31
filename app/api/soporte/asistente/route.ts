import { z } from 'zod';
import { json, leer, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { asistenteSoporte, type Video } from '@/lib/soporte';
import { costoUsd } from '@/lib/consumo-ia';
import { AVISO_LIMITE, puedeUsar } from '@/lib/limites';
import { claudeDe } from '@/lib/claude';
import { MODELO_CHAT } from '@/lib/agente';
import type { Plan } from '@/lib/planes';

const Cuerpo = z.object({ negocio_id: z.string().uuid(), historial: z.array(z.object({ rol: z.enum(['usuario', 'soporte']), texto: z.string().max(2000) })).min(1).max(30) });

export async function POST(req: Request) {
  const b = await leer(req, Cuerpo);
  if (!b) return json({ error: 'Datos incompletos' }, 400);
  const p = await permiso(b.negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  // El chat de soporte solo muestra "respuesta"
  if (!(await puedeUsar(req.headers, p.uid, 'ia', 'ia_dia'))) return json({ respuesta: AVISO_LIMITE, ticket: null }, 429);
  const sb = admin();
  const { data: n } = await sb.from('negocios').select('nombre, plan, estado, pausado_por_cartera, agencia:agencias(videos)').eq('id', p.negocio.id).single();
  const videos = ((n?.agencia as unknown as { videos: Video[] } | null)?.videos ?? []);
  try {
    const r = await asistenteSoporte(await claudeDe(sb, p.negocio.id), { plan: n!.plan as Plan, negocio: n!.nombre, estado: n!.estado, pausado: n!.pausado_por_cartera, videos, historial: b.historial });
    await sb.from('consumo').insert({ negocio_id: p.negocio.id, tipo: 'ia_usd', cantidad: costoUsd(MODELO_CHAT, r.uso) });
    let ticket: string | null = null;
    if (r.crear_ticket) {
      const detalle = b.historial.map((t) => `${t.rol === 'usuario' ? 'Usuario' : 'Soporte'}: ${t.texto}`).join('\n') + `\nSoporte: ${r.respuesta}`;
      const { data } = await p.sb.from('tickets').insert({ negocio_id: p.negocio.id, asunto: r.asunto || 'Consulta de soporte', detalle, canal: 'asistente', prioridad: r.critica ? 'critica' : 'normal' }).select('id').single();
      ticket = data?.id ?? null;
    }
    return json({ respuesta: r.respuesta, ticket, critica: r.critica });
  } catch (e) {
    console.error('[soporte]', e);
    return json({ respuesta: 'El asistente no está disponible ahora. Crea la solicitud abajo o escríbenos por WhatsApp.', ticket: null }, 200);
  }
}
