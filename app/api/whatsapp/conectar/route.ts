import { z } from 'zod';
import { json, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { completarRegistro } from '@/lib/whatsapp';

const Cuerpo = z.object({ negocio_id: z.string().uuid(), code: z.string(), waba_id: z.string(), phone_number_id: z.string().optional(), coexistencia: z.boolean().default(false) });

// Termina el registro integrado de Meta (botón "Conectar WhatsApp")
export async function POST(req: Request) {
  const b = Cuerpo.safeParse(await req.json());
  if (!b.success) return json({ error: 'Datos incompletos' }, 400);
  if (!(await permiso(b.data.negocio_id))) return json({ error: 'Sin permiso' }, 403);
  try {
    const r = await completarRegistro(b.data.code, b.data.waba_id, b.data.phone_number_id, b.data.coexistencia);
    const sb = admin();
    await sb.from('negocios').update({
      waba_id: b.data.waba_id, phone_number_id: r.phoneNumberId, wa_token: r.token, wa_numero: r.numero, coexistencia: b.data.coexistencia,
    }).eq('id', b.data.negocio_id);
    await sb.from('alertas').insert({ negocio_id: b.data.negocio_id, tipo: 'cliente_nuevo', detalle: `WhatsApp conectado: ${r.numero} (${r.nombre})` });
    return json({ ok: true, numero: r.numero });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}
