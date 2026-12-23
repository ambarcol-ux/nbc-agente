import { after } from 'next/server';
import { firmaTiktok, type Aviso } from '@/lib/tiktok';
import { procesarTiktok } from '@/lib/procesar';

// Mensajes de TikTok: respondemos 200 de inmediato y procesamos después
export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!firmaTiktok(cuerpo, req.headers.get('tiktok-signature'))) {
    console.warn('[tiktok] firma inválida: revisar TIKTOK_APP_SECRET');
    return new Response('Firma inválida', { status: 401 });
  }
  const aviso = JSON.parse(cuerpo) as Aviso;
  console.log('[tiktok] recibido', aviso.event); // nunca el contenido ni el usuario
  after(() => procesarTiktok(aviso).catch((e) => console.error('[tiktok]', (e as Error).message)));
  return new Response('ok');
}
