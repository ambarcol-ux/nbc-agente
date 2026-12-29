import { usuario } from '@/lib/supabase';
import { PLANES, conIva, pesos, type Plan } from '@/lib/planes';
import { DIAS_CARTERA } from '@/lib/facturacion';
import { mensualidad } from '@/lib/modulos';
import Link from 'next/link';

const CONCEPTO: Record<string, string> = { implementacion: 'Implementación', mensualidad: 'Mensualidad', extras: 'Extras', modulo: 'Implementación de módulo' };

// Mi plan: lo que incluye, el consumo del mes y las facturas con su enlace de pago
export default async function MiPlan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('plan, pausado_por_cartera').eq('id', id).single();
  if (!n) return null;
  const plan = PLANES[n.plan as Plan];
  const [{ data: mods }, { count: sedes }] = await Promise.all([
    sb.from('negocio_modulos').select('modulo, activo, precio_mensual, precio_implementacion').eq('negocio_id', id),
    sb.from('sedes').select('id', { count: 'exact', head: true }).eq('negocio_id', id).eq('activa', true),
  ]);
  const men = mensualidad(n.plan as Plan, mods ?? [], sedes ?? 1);
  const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
  const { data: cons } = await sb.from('consumo').select('tipo, cantidad').eq('negocio_id', id).gte('created_at', inicio.toISOString()).in('tipo', ['conversacion', 'voz_tts_car']);
  const suma = (t: string) => (cons ?? []).filter((c) => c.tipo === t).reduce((s, c) => s + Number(c.cantidad), 0);
  const conv = suma('conversacion'), minutos = Math.round(suma('voz_tts_car') / 900);
  const { data: facturas } = await sb.from('facturas_nbc').select('*').eq('negocio_id', id).order('created_at', { ascending: false }).limit(24);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Mi plan: {plan.nombre}</h1>
      {n.pausado_por_cartera && <p className="tarjeta border-red-400/40 p-4 text-sm text-red-200">{plan.mensajes ? <>Tu agente está en pausa porque hay una factura con más de {DIAS_CARTERA} días sin pagar. Se reactiva solo apenas se confirme el pago.</> : <>Tienes una factura con más de {DIAS_CARTERA} días sin pagar.</>}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="etiqueta">Mensualidad</p><p className="text-2xl">{pesos(conIva(men.total))}</p><p className="text-xs text-suave">{pesos(men.total)} + IVA</p>
          <ul className="mt-2 space-y-0.5 text-xs text-suave">{men.lineas.map((l) => <li key={l.clave} className="flex justify-between gap-2"><span>{l.concepto}</span><span>{pesos(l.valor)}</span></li>)}</ul>
          <Link href={`/panel/${id}/modulos`} className="mt-2 inline-block text-xs underline">Agregar módulos</Link></div>
        {plan.mensajes && <>
        <div className="tarjeta p-5"><p className="etiqueta">Conversaciones este mes</p><p className="text-2xl">{conv} / {plan.conversaciones}</p>
          <div className="mt-2 h-1.5 rounded bg-borde"><div className="h-1.5 rounded bg-primario" style={{ width: `${Math.min(100, (conv / plan.conversaciones) * 100)}%` }} /></div>
          {conv > plan.conversaciones && <p className="mt-1 text-xs text-suave">{conv - plan.conversaciones} extra a {pesos(plan.extraConversacion)} c/u</p>}</div>
        <div className="tarjeta p-5"><p className="etiqueta">Minutos de voz</p><p className="text-2xl">{minutos} / {plan.minutosVoz}</p><p className="text-xs text-suave">Al acabarse, el agente responde con texto.</p></div>
        </>}
      </div>
      <section className="tarjeta p-5">
        <h2 className="mb-3 text-xl">Facturas</h2>
        {!facturas?.length ? <p className="text-sm text-suave">Aún no hay facturas.</p> : (
          <table className="w-full text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Concepto</th><th>Periodo</th><th>Total</th><th>Vence</th><th>Estado</th><th></th></tr></thead>
            <tbody>{facturas.map((f) => (
              <tr key={f.id} className="border-t border-borde">
                <td className="py-2">{CONCEPTO[f.concepto]}</td><td>{String(f.periodo).slice(0, 7)}</td><td>{pesos(Number(f.valor) + Number(f.iva))}</td><td>{f.vence}</td>
                <td><span className="chip">{f.estado}</span></td>
                <td>{f.url && f.estado !== 'pagada' && <a href={f.url} target="_blank" className="boton boton-primario text-xs">Pagar</a>}</td>
              </tr>))}</tbody></table>
        )}
      </section>
      <section className="tarjeta p-5"><h2 className="text-xl">Incluye</h2><ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-suave">{plan.incluye.map((x) => <li key={x}>{x}</li>)}</ul></section>
    </div>
  );
}
