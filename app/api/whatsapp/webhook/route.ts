import { after } from 'next/server';
import { firmaValida } from '@/lib/whatsapp';
import { procesarCambio, procesarMeta } from '@/lib/procesar';

// Verificación del webhook en Meta
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === process.env.META_VERIFY_TOKEN) {
    console.log('[webhook] Meta verificó la dirección');
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  console.warn('[webhook] verificación rechazada: el token no coincide');
  return new Response('Prohibido', { status: 403 });
}

// Mensajes entrantes: respondemos 200 de inmediato y procesamos después
export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!firmaValida(cuerpo, req.headers.get('x-hub-signature-256'))) {
    console.warn('[webhook] firma inválida: revisar META_APP_SECRET');
    return new Response('Firma inválida', { status: 401 });
  }
  const datos = JSON.parse(cuerpo);
  // Solo el tipo de aviso: nunca el contenido ni los teléfonos
  console.log('[webhook] recibido', datos.object, (datos.entry ?? []).flatMap((e: { changes?: { field: string }[] }) => (e.changes ?? []).map((c) => c.field)).join(','));
  after(async () => {
    // Un solo webhook para la app de Meta: WhatsApp, Messenger (object 'page') e Instagram
    if (datos.object === 'page' || datos.object === 'instagram') {
      for (const e of datos.entry ?? []) await procesarMeta(datos.object, e).catch((err) => console.error('[webhook meta]', err));
      return;
    }
    for (const e of datos.entry ?? []) for (const c of e.changes ?? []) {
      if (c.field === 'messages') await procesarCambio(c.value).catch((err) => console.error('[webhook]', err));
    }
  });
  return new Response('ok');
}
