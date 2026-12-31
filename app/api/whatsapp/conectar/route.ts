import { z } from 'zod';
import { json, leer, permisoDueno, SOLO_DUENO } from '@/lib/api';
import { cifrar } from '@/lib/cifrado';
import { ErrorVisible, mensajeVisible } from '@/lib/errores';
import { admin } from '@/lib/supabase';
import { completarRegistro } from '@/lib/whatsapp';

const Cuerpo = z.object({ negocio_id: z.string().uuid(), code: z.string().min(1).max(2000), waba_id: z.string().regex(/^\d{5,25}$/), phone_number_id: z.string().regex(/^\d{5,25}$/).optional(), coexistencia: z.boolean().default(false) });

// Termina el registro integrado de Meta (botón "Conectar WhatsApp")
export async function POST(req: Request) {
  const b = await leer(req, Cuerpo);
  if (!b) return json({ error: 'Datos incompletos' }, 400);
  if (!(await permisoDueno(b.negocio_id))) return json({ error: SOLO_DUENO }, 403);
  try {
    const sb = admin();
    const r = await completarRegistro(b.code, b.waba_id, b.phone_number_id, b.coexistencia, async (numero) => {
      const { data, error } = await sb.from('negocios').select('id').eq('phone_number_id', numero).neq('id', b.negocio_id).limit(1);
      if (error) throw new ErrorVisible('No se pudo comprobar el número. Intenta de nuevo.');
      return !data.length;
    });
    const { error } = await sb.from('negocios').update({
      waba_id: b.waba_id, phone_number_id: r.phoneNumberId, wa_token: cifrar(r.token), wa_numero: r.numero, coexistencia: b.coexistencia,
    }).eq('id', b.negocio_id);
    if (error) throw new Error(`Meta conectó el número, pero no se pudo guardar: ${error.message}`);
    await sb.from('alertas').insert({ negocio_id: b.negocio_id, tipo: 'cliente_nuevo', detalle: `WhatsApp conectado: ${r.numero} (${r.nombre})` });
    return json({ ok: true, numero: r.numero });
  } catch (e) {
    console.error('[conectar whatsapp]', b.negocio_id, (e as Error).message);
    return json({ error: mensajeVisible(e, 'No se pudo terminar la conexión con Meta. Intenta de nuevo.') }, 502);
  }
}
