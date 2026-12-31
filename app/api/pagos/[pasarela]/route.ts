import crypto from 'node:crypto';
import { json } from '@/lib/api';
import { abrir } from '@/lib/cifrado';
import { admin } from '@/lib/supabase';
import { firmaWompiValida, pagoMercadoPago } from '@/lib/pagos';
import { pagoConfirmado, type Ambito } from '@/lib/cobros';

/* eslint-disable @typescript-eslint/no-explicit-any */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Avisos de pago de Wompi, Bold y Mercado Pago.
// ?n=<id del negocio> para cobros del chat (llaves del negocio) o ?n=nbc para las facturas de NBC (llaves de NBC).
export async function POST(req: Request, { params }: { params: Promise<{ pasarela: string }> }) {
  const { pasarela } = await params;
  const u = new URL(req.url);
  const n = u.searchParams.get('n');
  if (n && n !== 'nbc' && !UUID.test(n)) return json({ error: 'Negocio no encontrado' }, 404);
  const cuerpo = await req.text();
  if (cuerpo.length > 100_000) return json({ error: 'Aviso demasiado grande' }, 413);
  const sb = admin();
  // Las llaves con que se valida el aviso deciden qué se puede pagar con él
  const ambito: Ambito = n && n !== 'nbc' ? { negocioId: n } : 'nbc';
  let llave = process.env.NBC_PASARELA_LLAVE ?? '', secreto = process.env.NBC_PASARELA_SECRETO ?? '';
  if (ambito !== 'nbc') {
    const { data } = await sb.from('negocios').select('pasarela_llave, pasarela_secreto').eq('id', ambito.negocioId).maybeSingle();
    if (!data) return json({ error: 'Negocio no encontrado' }, 404);
    llave = data.pasarela_llave ?? ''; secreto = abrir(data.pasarela_secreto ?? '');
  }
  let ev: Record<string, any> = {};
  try { ev = cuerpo ? JSON.parse(cuerpo) : {}; } catch { return json({ error: 'Aviso inválido' }, 400); }

  if (pasarela === 'wompi') {
    if (!secreto || !firmaWompiValida(ev as Parameters<typeof firmaWompiValida>[0], secreto)) return json({ error: 'Firma inválida' }, 401);
    const t = ev.data?.transaction;
    if (ev.event !== 'transaction.updated' || t?.status !== 'APPROVED') return json({ ok: true });
    const r = t.payment_link_id ? await pagoConfirmado(sb, ambito, { url: `https://checkout.wompi.co/l/${t.payment_link_id}` }, t.amount_in_cents / 100)
      : await pagoConfirmado(sb, ambito, { referencia: t.reference }, t.amount_in_cents / 100);
    return json({ ok: true, r });
  }

  if (pasarela === 'bold') {
    // Bold firma con HMAC-SHA256 del cuerpo en base64, usando la llave secreta
    const firma = crypto.createHmac('sha256', secreto).update(Buffer.from(cuerpo).toString('base64')).digest('hex');
    const llega = req.headers.get('x-bold-signature') ?? '';
    if (!secreto || firma.length !== llega.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(llega))) return json({ error: 'Firma inválida' }, 401);
    if (ev.type !== 'SALE_APPROVED') return json({ ok: true });
    const enlace = ev.data?.metadata?.reference ?? ev.data?.payment_link;
    if (!enlace) return json({ ok: true });
    return json({ ok: true, r: await pagoConfirmado(sb, ambito, { enlace }, Number(ev.data?.amount?.total)) });
  }

  if (pasarela === 'mercadopago') {
    const id = ev.data?.id ?? u.searchParams.get('data.id') ?? u.searchParams.get('id');
    if (id && !/^\d{1,20}$/.test(String(id))) return json({ ok: true });
    if ((ev.type ?? u.searchParams.get('type') ?? u.searchParams.get('topic')) !== 'payment' || !id || !llave) return json({ ok: true });
    const p = await pagoMercadoPago(llave, String(id)); // se consulta a Mercado Pago: no confiamos en el aviso
    if (p?.estado !== 'approved' || !p.referencia) return json({ ok: true });
    return json({ ok: true, r: await pagoConfirmado(sb, ambito, { referencia: p.referencia }, p.valor) });
  }
  return json({ error: 'Pasarela desconocida' }, 404);
}
