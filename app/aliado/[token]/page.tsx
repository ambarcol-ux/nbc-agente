import { notFound } from 'next/navigation';
import { admin } from '@/lib/supabase';
import { modulosNegocio } from '@/lib/api';
import { pesos } from '@/lib/planes';
import { qr } from '@/lib/qr';
import PortalLotes from '@/components/PortalLotes';

// Portal del aliado: su código, el enlace para compartir, sus referidos y sus comisiones
export default async function PortalAliado({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ r?: string }> }) {
  const { token } = await params;
  const sb = admin();
  const { data: a } = await sb.from('aliados').select('id, nombre, codigo, descuento_pct, comision_pct, activo, negocio_id, negocio:negocios(nombre, plan, wa_numero)').eq('token_portal', token).maybeSingle();
  const n = a?.negocio as unknown as { nombre: string; plan: string; wa_numero: string | null } | null;
  if (!a || !a.activo || !n) notFound();
  const modulos = await modulosNegocio(sb, a.negocio_id, n.plan);
  if (!modulos.has('aliados')) notFound();
  // Con el módulo de Lotes el portal es el del vendedor: plano, ventas y comisiones por cuotas
  if (modulos.has('lotes')) return (
    <main className="mx-auto max-w-4xl space-y-6 px-5 py-10">
      <div><p className="text-sm text-suave">Vendedores de {n.nombre}</p><h1 className="text-4xl">Hola, {a.nombre}</h1></div>
      <PortalLotes aliado={a} negocioId={a.negocio_id} token={token} resultado={(await searchParams).r} />
    </main>
  );
  const { data: refs } = await sb.from('referidos_aliado').select('cliente, valor_venta, comision, estado, created_at').eq('aliado_id', a.id).order('created_at', { ascending: false });
  const wa = String(n.wa_numero ?? '').replace(/\D/g, '');
  const enlace = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(`Hola, vengo de parte de ${a.nombre}. Mi código es ${a.codigo}`)}` : null;
  const lista = refs ?? [];
  const suma = (e: string) => lista.filter((r) => r.estado === e).reduce((s, r) => s + Number(r.comision), 0);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-10">
      <div><p className="text-sm text-suave">Aliados de {n.nombre}</p><h1 className="text-4xl">Hola, {a.nombre}</h1></div>
      <section className="tarjeta grid items-center gap-5 p-5 sm:grid-cols-[1fr_auto]">
        <div><p className="etiqueta">Tu código</p><p className="font-serif text-4xl tracking-wider">{a.codigo}</p>
          <p className="mt-2 text-sm text-suave">Tus referidos tienen {a.descuento_pct} % de descuento y tú ganas el {a.comision_pct} % de cada compra.</p>
          {enlace && <p className="mt-3 break-all text-xs">Comparte este enlace: <a href={enlace} className="underline">{enlace}</a></p>}</div>
        {enlace && <img src={await qr(enlace)} alt="QR para compartir" className="w-40 rounded-xl" />}
      </section>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="etiqueta">Referidos</p><p className="font-serif text-3xl">{lista.length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Comisión por cobrar</p><p className="font-serif text-3xl">{pesos(suma('compro'))}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Comisión pagada</p><p className="font-serif text-3xl">{pesos(suma('comision_pagada'))}</p></div>
      </div>
      <section className="tarjeta p-5"><h2 className="text-xl">Tus referidos</h2>
        <ul className="mt-2 space-y-1 text-sm">{lista.map((r, i) => <li key={i}>{new Date(r.created_at).toLocaleDateString('es-CO')} · {(r.cliente ?? 'Cliente').split(' ')[0]} · {r.estado === 'referido' ? 'aún no compra' : `compró · comisión ${pesos(Number(r.comision))}${r.estado === 'comision_pagada' ? ' (pagada)' : ''}`}</li>)}</ul>
        {!lista.length && <p className="text-sm text-suave">Aún no tienes referidos. Comparte tu código.</p>}</section>
    </main>
  );
}
