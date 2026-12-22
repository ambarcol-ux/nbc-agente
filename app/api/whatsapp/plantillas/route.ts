import { z } from 'zod';
import { json, permiso } from '@/lib/api';
import { DEMO } from '@/lib/demo';
import { CATEGORIAS_PLANTILLA, errorDeMeta, errorPlantilla, IDIOMAS_PLANTILLA, type CategoriaPlantilla, type IdiomaPlantilla } from '@/lib/plantillas';
import { admin } from '@/lib/supabase';
import { crearPlantilla } from '@/lib/whatsapp';

const Cuerpo = z.object({
  negocio_id: z.string().uuid(),
  nombre: z.string().max(512),
  categoria: z.enum(Object.keys(CATEGORIAS_PLANTILLA) as [CategoriaPlantilla, ...CategoriaPlantilla[]]),
  idioma: z.enum(Object.keys(IDIOMAS_PLANTILLA) as [IdiomaPlantilla, ...IdiomaPlantilla[]]),
  texto: z.string().max(5000),
  ejemplos: z.array(z.string().max(500)).max(50),
});

// Envía una plantilla nueva a Meta. No enciende el agente ni escribe a ningún cliente: sirve también en una empresa pausada.
export async function POST(req: Request) {
  const b = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!b.success) return json({ error: 'Datos incompletos' }, 400);
  const { negocio_id, ...p } = b.data;
  if (!(await permiso(negocio_id))) return json({ error: 'Sin permiso' }, 403);
  const falta = errorPlantilla(p);
  if (falta) return json({ error: falta }, 400);
  if (DEMO) {
    await admin().from('plantillas_demo').insert({ negocio_id, name: p.nombre, language: p.idioma, status: 'PENDING', category: p.categoria, components: [{ type: 'BODY', text: p.texto.trim() }] });
    return json({ ok: true, estado: 'PENDING' });
  }
  const { data: n, error } = await admin().from('negocios').select('waba_id, wa_token').eq('id', negocio_id).single();
  if (error) return json({ error: 'No se pudo leer la conexión de WhatsApp. Intenta de nuevo.' }, 500);
  if (!n.waba_id || !n.wa_token) return json({ error: 'Primero conecta el número en la sección WhatsApp.' }, 409);
  try {
    const r = await crearPlantilla(n.waba_id, n.wa_token, p);
    return json({ ok: true, estado: r.status });
  } catch (e) {
    console.error('[plantillas]', negocio_id, (e as Error).message);
    return json({ error: errorDeMeta(e) }, 502);
  }
}
