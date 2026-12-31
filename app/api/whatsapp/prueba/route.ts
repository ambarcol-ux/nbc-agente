import { z } from 'zod';
import { json, permiso } from '@/lib/api';
import { cifrar } from '@/lib/cifrado';
import { ErrorVisible, mensajeVisible } from '@/lib/errores';
import { admin, sesion } from '@/lib/supabase';
import { conectarPrueba } from '@/lib/whatsapp';

const Id = z.string().trim().regex(/^\d{5,25}$/);
const Cuerpo = z.object({ negocio_id: z.string().uuid(), waba_id: Id, phone_number_id: Id, token: z.string().trim().min(20).max(1000) });

// Conecta el número de prueba de Meta. Solo la agencia y solo en una empresa pausada (de prueba): nunca en un cliente activo.
export async function POST(req: Request) {
  const b = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!b.success) return json({ error: 'Revisa los datos: los dos identificadores son solo números.' }, 400);
  const { negocio_id, waba_id, phone_number_id, token } = b.data;
  const p = await permiso(negocio_id);
  if (!p || !(await sesion())?.esAdmin) return json({ error: 'Sin permiso' }, 403);
  if (p.negocio.estado !== 'pausado') return json({ error: 'El número de prueba solo se conecta en una empresa pausada.' }, 409);
  try {
    const sb = admin();
    const [propio, ajeno] = await Promise.all([
      sb.from('negocios').select('phone_number_id').eq('id', negocio_id).single(),
      sb.from('negocios').select('id').eq('phone_number_id', phone_number_id).neq('id', negocio_id).limit(1),
    ]);
    if (propio.error || ajeno.error) throw new ErrorVisible('No se pudo comprobar el número. Intenta de nuevo.');
    // Se puede repetir con el mismo número para renovar el token, que Meta vence pronto
    if (propio.data.phone_number_id && propio.data.phone_number_id !== phone_number_id) return json({ error: 'Esta empresa ya tiene otro número conectado.' }, 409);
    if (ajeno.data.length) return json({ error: 'Ese número ya está conectado a otra empresa de la plataforma.' }, 409);
    const numero = await conectarPrueba(waba_id, phone_number_id, token);
    const { error } = await sb.from('negocios').update({ waba_id, phone_number_id, wa_token: cifrar(token), wa_numero: numero, coexistencia: false }).eq('id', negocio_id);
    if (error) throw new Error(`No se pudo guardar: ${error.message}`);
    return json({ ok: true, numero });
  } catch (e) {
    console.error('[número de prueba]', negocio_id, (e as Error).message);
    return json({ error: mensajeVisible(e, 'No se pudo conectar el número de prueba. Revisa los datos e intenta de nuevo.') }, 502);
  }
}
