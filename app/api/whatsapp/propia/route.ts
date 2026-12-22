import { z } from 'zod';
import { json, permiso } from '@/lib/api';
import { cifrar } from '@/lib/cifrado';
import { admin, sesion } from '@/lib/supabase';
import { conectarPropia } from '@/lib/whatsapp';

const Id = z.string().trim().regex(/^\d{5,25}$/);
const Cuerpo = z.object({
  negocio_id: z.string().uuid(), app_id: Id, waba_id: Id, phone_number_id: Id,
  app_secreto: z.string().trim().regex(/^[a-f0-9]{32}$/i), token: z.string().trim().min(20).max(1000),
  pin: z.string().trim().regex(/^(\d{6})?$/).optional(),
});

// Conecta el número de una empresa con la app de Meta de esa misma empresa. Solo la agencia.
export async function POST(req: Request) {
  const b = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!b.success) return json({ error: 'Revisa los datos: los identificadores son solo números, la clave secreta tiene 32 caracteres y el PIN 6 dígitos.' }, 400);
  const { negocio_id, app_id, waba_id, phone_number_id, app_secreto, token, pin } = b.data;
  if (!(await permiso(negocio_id)) || !(await sesion())?.esAdmin) return json({ error: 'Sin permiso' }, 403);
  try {
    const sb = admin();
    const [propio, ajeno] = await Promise.all([
      sb.from('negocios').select('phone_number_id').eq('id', negocio_id).single(),
      sb.from('negocios').select('id').eq('phone_number_id', phone_number_id).neq('id', negocio_id).limit(1),
    ]);
    if (propio.error || ajeno.error) throw new Error('No se pudo comprobar el número. Intenta de nuevo.');
    if (propio.data.phone_number_id && propio.data.phone_number_id !== phone_number_id) return json({ error: 'Esta empresa ya tiene otro número conectado.' }, 409);
    if (ajeno.data.length) return json({ error: 'Ese número ya está conectado a otra empresa de la plataforma.' }, 409);
    const numero = await conectarPropia({ appId: app_id, secreto: app_secreto, wabaId: waba_id, phoneNumberId: phone_number_id, token, pin });
    const app = await sb.from('whatsapp_app_propia').upsert({ negocio_id, app_id, app_secreto: cifrar(app_secreto), updated_at: new Date().toISOString() });
    if (app.error) throw new Error(`No se pudo guardar: ${app.error.message}`);
    const { error } = await sb.from('negocios').update({ waba_id, phone_number_id, wa_token: token, wa_numero: numero, coexistencia: false }).eq('id', negocio_id);
    if (error) throw new Error(`No se pudo guardar: ${error.message}`);
    await sb.from('alertas').insert({ negocio_id, tipo: 'cliente_nuevo', detalle: `WhatsApp conectado con la app de Meta de la empresa: ${numero}` });
    return json({ ok: true, numero });
  } catch (e) {
    console.error('[app propia]', negocio_id, (e as Error).message);
    return json({ error: (e as Error).message }, 502);
  }
}
