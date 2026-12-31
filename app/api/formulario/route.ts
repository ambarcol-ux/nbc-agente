import { admin } from '@/lib/supabase';
import { z } from 'zod';
import { json, leer, permiso } from '@/lib/api';
import { faltantes, pares, type Datos } from '@/lib/formulario';

// Los chats de ejemplo y el catálogo pueden ser largos; el resto son respuestas cortas
const Avance = z.object({ negocio_id: z.string().uuid(), datos: z.record(z.string().max(60), z.string().max(200_000)).refine((d) => Object.keys(d).length <= 100), paso: z.number().int().min(1).max(50) });

// Guarda el avance del formulario
export async function PUT(req: Request) {
  const b = await leer(req, Avance);
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { negocio_id, datos, paso } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  await p.sb.from('formularios').upsert({ negocio_id, datos, paso_actual: paso, updated_at: new Date().toISOString() });
  return json({ ok: true });
}

// Envía el formulario: revisa lo clave, carga preguntas frecuentes y avisa al equipo técnico
export async function POST(req: Request) {
  const b = await leer(req, z.object({ negocio_id: z.string().uuid() }));
  if (!b) return json({ error: 'Datos inválidos' }, 400);
  const { negocio_id } = b;
  const p = await permiso(negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const { data: f } = await p.sb.from('formularios').select('datos').eq('negocio_id', negocio_id).single();
  const datos = (f?.datos ?? {}) as Datos;
  const falta = faltantes(datos, p.negocio.plan);
  if (falta.length) return json({ error: 'Falta información clave', faltantes: falta }, 422);

  await admin().from('negocios').update({
    nombre: datos.nombre || p.negocio.nombre,
    agente_nombre: datos.agente_nombre || 'Asistente',
    humano_nombre: datos.humano_nombre || null, humano_whatsapp: (datos.humano_whatsapp || '').replace(/\D/g, '') || null, horario_humano: datos.horario_humano || null,
    razon_social: datos.razon_social || null, nit: datos.nit || null, responsable_datos: datos.responsable_datos || null,
    estado: p.negocio.estado === 'formulario' ? 'configuracion' : p.negocio.estado,
  }).eq('id', negocio_id);
  const faq = pares(datos.faq);
  if (faq.length) {
    await p.sb.from('preguntas').delete().eq('negocio_id', negocio_id).eq('origen', 'formulario');
    await p.sb.from('preguntas').insert(faq.map((q) => ({ negocio_id, ...q, origen: 'formulario', aprobada: true })));
  }
  await p.sb.from('formularios').update({ enviado_at: new Date().toISOString() }).eq('negocio_id', negocio_id);
  await p.sb.from('alertas').insert({ negocio_id, tipo: 'cliente_nuevo', detalle: `Formulario enviado por ${datos.nombre}. Listo para configurar.` });
  await p.sb.from('tickets').insert({ negocio_id, asunto: `Implementación: ${datos.nombre}`, detalle: 'Revisar formulario, configurar agente con la plantilla del sector y probar con 20 preguntas.', canal: 'sistema' });
  return json({ ok: true });
}
