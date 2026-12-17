import crypto from 'node:crypto';
import { json } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { firmaWompiValida, pagoMercadoPago } from '@/lib/pagos';
import { pagoConfirmado } from '@/lib/cobros';

// Avisos de pago de Wompi, Bold y Mercado Pago.
// ?n=<id del negocio> para cobros del chat (llaves del negocio) o ?n=nbc para las facturas de NBC (llaves de NBC).
export async function POST(req: Request, { params }: { params: Promise<{ pasarela: string }> }) {
  const { pasarela } = await params;
  const u = new URL(req.url);
  const n = u.searchParams.get('n');
  const cuerpo = await req.text();
  const sb = admin();
  let llave = process.env.NBC_PASARELA_LLAVE ?? '', secreto = process.env.NBC_PASARELA_SECRETO ?? '';
  if (n && n !== 'nbc') {
    const { data } = await sb.from('negocios').select('pasarela_llave, pasarela_secreto').eq('id', n).maybeSingle();
    if (!data) return json({ error: 'Negocio no encontrado' }, 404);
    llave = data.pasarela_llave ?? ''; secreto = data.pasarela_secreto ?? '';
  }

  if (pasarela === 'wompi') {
    const ev = JSON.parse(cuerpo);
    if (!secreto || !firmaWompiValida(ev, secreto)) return json({ error: 'Firma inválida' }, 401);
    const t = ev.data?.transaction;
    if (ev.event !== 'transaction.updated' || t?.status !== 'APPROVED') return json({ ok: true });
    const r = t.payment_link_id ? await pagoConfirmado(sb, { url: `https://checkout.wompi.co/l/${t.payment_link_id}` }, t.amount_in_cents / 100)
      : await pagoConfirmado(sb, { referencia: t.reference }, t.amount_in_cents / 100);
    return json({ ok: true, r });
  }

  if (pasarela === 'bold') {
    // Bold firma con HMAC-SHA256 del cuerpo en base64, usando la llave secreta
    const firma = crypto.createHmac('sha256', secreto).update(Buffer.from(cuerpo).toString('base64')).digest('hex');
    const llega = req.headers.get('x-bold-signature') ?? '';
    if (!secreto || firma.length !== llega.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(llega))) return json({ error: 'Firma inválida' }, 401);
    const ev = JSON.parse(cuerpo);
    if (ev.type !== 'SALE_APPROVED') return json({ ok: true });
    const enlace = ev.data?.metadata?.reference ?? ev.data?.payment_link;
    if (!enlace) return json({ ok: true });
    return json({ ok: true, r: await pagoConfirmado(sb, { enlace }, Number(ev.data?.amount?.total) || undefined) });
  }

  if (pasarela === 'mercadopago') {
    const ev = cuerpo ? JSON.parse(cuerpo) : {};
    const id = ev.data?.id ?? u.searchParams.get('data.id') ?? u.searchParams.get('id');
    if ((ev.type ?? u.searchParams.get('type') ?? u.searchParams.get('topic')) !== 'payment' || !id || !llave) return json({ ok: true });
    const p = await pagoMercadoPago(llave, String(id)); // se consulta a Mercado Pago: no confiamos en el aviso
    if (p?.estado !== 'approved' || !p.referencia) return json({ ok: true });
    return json({ ok: true, r: await pagoConfirmado(sb, { referencia: p.referencia }, p.valor) });
  }
  return json({ error: 'Pasarela desconocida' }, 404);
}
