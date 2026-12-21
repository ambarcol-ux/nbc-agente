import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { admin } from '@/lib/supabase';
import { modulosNegocio } from '@/lib/api';
import { registrarReferido } from '@/lib/aliados';
import { celular, qr } from '@/lib/qr';
import { cargarVentas } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';
import Refrescar from './Refrescar';

const ETAPA: Record<string, string> = { nuevo: 'nuevo', conversando: 'conversando', interesado: 'interesado', negociando: 'negociando', ganado: 'compró', perdido: 'no compró' };

/** El vendedor registra un interesado: queda en el CRM a su nombre. Si ya estaba, se respeta a quien llegó primero. */
async function registrar(token: string, f: FormData) {
  'use server';
  const sb = admin(), volver = (r: string) => redirect(`/aliado/${token}?r=${r}`);
  const { data: a } = await sb.from('aliados').select('id, nombre, activo, negocio_id, negocio:negocios(plan)').eq('token_portal', token).maybeSingle();
  if (!a?.activo) return;
  const mods = await modulosNegocio(sb, a.negocio_id, (a.negocio as unknown as { plan: string }).plan);
  if (!mods.has('aliados') || !mods.has('lotes')) return;
  const nombre = String(f.get('nombre') || '').trim().slice(0, 80), tel = celular(String(f.get('telefono') || ''));
  if (!nombre || !tel || f.get('autoriza') !== 'on') return volver('datos');
  const { count } = await sb.from('contactos').select('id', { count: 'exact', head: true }).eq('aliado_id', a.id).eq('origen', 'vendedor').gte('created_at', new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) >= 50) return volver('limite');
  const { data: ya } = await sb.from('contactos').select('id').eq('negocio_id', a.negocio_id).eq('canal', 'whatsapp').eq('wa_id', tel).maybeSingle();
  if (ya) return volver('existe');
  // Sin consentimiento_at: la IA le pide su propia autorización (Ley 1581) cuando escriba
  const { data: c } = await sb.from('contactos').insert({ negocio_id: a.negocio_id, canal: 'whatsapp', wa_id: tel, nombre, origen: 'vendedor', etapa: 'nuevo', temperatura: 'tibio', en_humano: false, notas: String(f.get('nota') || '').trim().slice(0, 300) || null }).select('id').single();
  if (!c) return volver('existe');
  await registrarReferido(sb, a.negocio_id, a.id, c.id, nombre);
  await sb.from('alertas').insert({ negocio_id: a.negocio_id, tipo: 'lotes', detalle: `${a.nombre} registró un interesado: ${nombre} (+${tel}).` });
  revalidatePath(`/aliado/${token}`);
  volver('ok');
}

/** Portal del vendedor de lotes: enlace para compartir, interesados, ventas y ganancias al día. */
export default async function PortalLotes({ aliado: a, negocioId, token, resultado }: { aliado: { id: string; codigo: string }; negocioId: string; token: string; resultado?: string }) {
  const sb = admin();
  const [ventas, { data: prospectos }, { data: liqs }] = await Promise.all([
    cargarVentas(sb, negocioId),
    sb.from('contactos').select('id, nombre, etapa, created_at').eq('negocio_id', negocioId).eq('aliado_id', a.id).order('created_at', { ascending: false }).limit(100),
    sb.from('liquidaciones_comision').select('id, hasta, bruto, retencion, neto, estado').eq('negocio_id', negocioId).eq('aliado_id', a.id).neq('estado', 'anulada').order('hasta', { ascending: false }).limit(24),
  ]);
  const mias = ventas.flatMap((v) => v.comisiones.filter((c) => c.aliado_id === a.id).map((c) => ({ v, c })));
  const suma = (f: (c: (typeof mias)[number]['c']) => number) => mias.reduce((s, x) => s + f(x.c), 0);
  const enlace = `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/lotes/${negocioId}?ref=${a.codigo}`;
  const aviso: Record<string, string> = { ok: 'Listo, el interesado quedó a tu nombre.', datos: 'Revisa el nombre, el celular y la autorización.', existe: 'Ese cliente ya está registrado. Pregunta en la empresa quién lo atiende.', limite: 'Llegaste al máximo de registros por hoy.' };
  return (<>
    <Refrescar segundos={60} />
    <section className="tarjeta grid items-center gap-5 p-5 sm:grid-cols-[1fr_auto]">
      <div><p className="etiqueta">Tu código</p><p className="font-serif text-4xl tracking-wider">{a.codigo}</p><p className="mt-2 text-sm text-suave">Comparte tu enlace: tiene el plano al día, las fichas de los lotes y el simulador de cuotas. Quien escriba desde ahí queda a tu nombre.</p>
        <p className="mt-2 break-all text-sm"><a href={enlace} target="_blank" className="underline">{enlace}</a></p>
        <a href={`https://wa.me/?text=${encodeURIComponent(`Mira los lotes disponibles y simula tu cuota: ${enlace}`)}`} target="_blank" className="boton boton-primario mt-3 text-sm">Compartir por WhatsApp</a></div>
      <img src={await qr(enlace)} alt="QR para compartir" className="w-40 rounded-xl" />
    </section>
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[['Comisión de tus ventas', suma((c) => c.valor)], ['Ya ganada', suma((c) => c.liberado)], ['Pagada', suma((c) => c.pagado)], ['Por cobrar', suma((c) => c.liberado - c.pagado)]].map(([t, x]) => <div key={t} className="tarjeta p-4"><p className="etiqueta">{t}</p><p className="font-serif text-2xl">{pesos(Number(x))}</p></div>)}</div>
    <section className="tarjeta p-5"><h2 className="text-xl">Tus ventas</h2>
      <ul className="mt-2 divide-y divide-borde text-sm">{mias.map(({ v, c }) => { const pct = v.cartera.total ? Math.round((v.cartera.pagado / v.cartera.total) * 100) : 0; return (
        <li key={c.id} className="py-3"><p className="flex justify-between gap-3 font-medium"><span>Lote {v.lote} · {v.cliente.split(' ')[0]} {v.estado === 'anulada' && '(anulada)'}</span><span>{pesos(c.valor)}</span></p>
          <div className="my-1.5 h-1.5 rounded bg-borde"><div className="h-1.5 rounded bg-exito" style={{ width: `${pct}%` }} /></div><p className="text-xs text-suave">El cliente ha pagado el {pct} %. Has ganado {pesos(c.liberado)}. {c.detalle ? `Tu comisión: ${c.detalle}.` : ''}</p></li>); })}</ul>
      {!mias.length && <p className="text-sm text-suave">Aún no tienes ventas. Comparte tu enlace para empezar.</p>}</section>
    <div className="grid items-start gap-6 sm:grid-cols-2">
      <section className="tarjeta p-5"><h2 className="text-xl">Tus interesados</h2><ul className="mt-2 space-y-1 text-sm">{(prospectos ?? []).map((p) => <li key={p.id} className="flex justify-between gap-2"><span>{p.nombre ?? 'Cliente del chat'}</span><span className="chip">{ETAPA[p.etapa] ?? p.etapa}</span></li>)}</ul>{!prospectos?.length && <p className="text-sm text-suave">Todavía ninguno.</p>}</section>
      <form action={registrar.bind(null, token)} className="tarjeta grid gap-2 p-5"><h2 className="text-xl">Registrar un interesado</h2>{resultado && aviso[resultado] && <p role="status" className={`text-sm ${resultado === 'ok' ? 'text-exito' : 'text-red-500'}`}>{aviso[resultado]}</p>}
        <input name="nombre" required placeholder="Nombre" aria-label="Nombre" className="campo" /><input name="telefono" required inputMode="tel" placeholder="Celular" aria-label="Celular" className="campo" /><input name="nota" placeholder="Qué busca (opcional)" aria-label="Qué busca" className="campo" />
        <label className="flex gap-2 text-xs text-suave"><input type="checkbox" name="autoriza" required />Esta persona me autorizó a compartir sus datos para que la contacten (Ley 1581 de 2012).</label><button className="boton boton-primario">Registrar</button></form>
    </div>
    {!!liqs?.length && <section className="tarjeta p-5"><h2 className="text-xl">Tus liquidaciones</h2><ul className="mt-2 space-y-1 text-sm">{liqs.map((l) => <li key={l.id} className="flex justify-between"><span>Hasta el {l.hasta}{Number(l.retencion) > 0 && <span className="text-xs text-suave"> · retención {pesos(Number(l.retencion))}</span>}</span><span>{pesos(Number(l.neto))} <span className="chip">{l.estado}</span></span></li>)}</ul></section>}
  </>);
}
