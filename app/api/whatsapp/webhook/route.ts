import { after } from 'next/server';
import { firmaValida } from '@/lib/whatsapp';
import { procesarCambio } from '@/lib/procesar';

// Verificación del webhook en Meta
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === process.env.META_VERIFY_TOKEN) {
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('Prohibido', { status: 403 });
}

// Mensajes entrantes: respondemos 200 de inmediato y procesamos después
export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!firmaValida(cuerpo, req.headers.get('x-hub-signature-256'))) return new Response('Firma inválida', { status: 401 });
  const datos = JSON.parse(cuerpo);
  after(async () => {
    for (const e of datos.entry ?? []) for (const c of e.changes ?? []) {
      if (c.field === 'messages') await procesarCambio(c.value).catch((err) => console.error('[webhook]', err));
    }
  });
  return new Response('ok');
}
