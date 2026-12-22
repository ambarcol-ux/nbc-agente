import { after } from 'next/server';
import { z } from 'zod';
import { descifrar } from '@/lib/cifrado';
import { procesarCambio } from '@/lib/procesar';
import { admin } from '@/lib/supabase';
import { firmaValida, verificacionDe } from '@/lib/whatsapp';

// Webhook de una empresa que usa su propia app de Meta. El de la plataforma está en ../route.ts y no cambia.
type Ctx = { params: Promise<{ negocio: string }> };
type Aviso = { object?: string; entry?: { changes?: { field: string; value: Parameters<typeof procesarCambio>[0] }[] }[] };

export async function GET(req: Request, { params }: Ctx) {
  const { negocio } = await params;
  const u = new URL(req.url);
  if (z.string().uuid().safeParse(negocio).success && u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === verificacionDe(negocio)) {
    console.log('[webhook propio] Meta verificó la dirección', negocio);
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  console.warn('[webhook propio] verificación rechazada');
  return new Response('Prohibido', { status: 403 });
}

export async function POST(req: Request, { params }: Ctx) {
  const { negocio } = await params;
  if (!z.string().uuid().safeParse(negocio).success) return new Response('No encontrado', { status: 404 });
  const cuerpo = await req.text();
  const sb = admin();
  const [app, neg] = await Promise.all([
    sb.from('whatsapp_app_propia').select('app_secreto').eq('negocio_id', negocio).maybeSingle(),
    sb.from('negocios').select('phone_number_id').eq('id', negocio).maybeSingle(),
  ]);
  if (app.error || neg.error) { console.error('[webhook propio]', negocio, app.error?.message ?? neg.error?.message); return new Response('Error', { status: 500 }); } // Meta reintenta
  if (!app.data || !firmaValida(cuerpo, req.headers.get('x-hub-signature-256'), descifrar(app.data.app_secreto))) {
    console.warn('[webhook propio] firma inválida o empresa sin app propia', negocio);
    return new Response('Firma inválida', { status: 401 });
  }
  const datos = JSON.parse(cuerpo) as Aviso;
  const cambios = (datos.entry ?? []).flatMap((e) => e.changes ?? []);
  console.log('[webhook propio] recibido', negocio, cambios.map((c) => c.field).join(','));
  after(async () => {
    for (const c of cambios) {
      // La clave de una empresa solo sirve para los mensajes de su propio número
      if (c.field !== 'messages' || !neg.data?.phone_number_id || c.value?.metadata?.phone_number_id !== neg.data.phone_number_id) continue;
      await procesarCambio(c.value).catch((err) => console.error('[webhook propio]', negocio, err));
    }
  });
  return new Response('ok');
}
