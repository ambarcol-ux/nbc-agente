import { notFound } from 'next/navigation';
import { admin } from '@/lib/supabase';
import { modulosNegocio } from '@/lib/api';
import { pesos } from '@/lib/planes';

// Portal del proveedor: sus pedidos, lo pagado y lo pendiente (solo lectura, con su enlace privado)
export default async function PortalProveedor({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sb = admin();
  const { data: p } = await sb.from('proveedores').select('id, nombre, negocio_id, activo, negocio:negocios(nombre, plan)').eq('token_portal', token).maybeSingle();
  const n = p?.negocio as unknown as { nombre: string; plan: string } | null;
  if (!p || !p.activo || !n || !(await modulosNegocio(sb, p.negocio_id, n.plan)).has('proveedores')) notFound();
  const [{ data: compras }, { data: pagos }] = await Promise.all([
    sb.from('compras').select('id, numero, fecha, vence, items, total, pagado, estado').eq('proveedor_id', p.id).neq('estado', 'anulada').order('numero', { ascending: false }),
    sb.from('pagos_proveedor').select('compra_id, valor, fecha, metodo').eq('negocio_id', p.negocio_id).order('fecha', { ascending: false }),
  ]);
  const ids = new Set((compras ?? []).map((c) => c.id));
  const misPagos = (pagos ?? []).filter((x) => ids.has(x.compra_id));
  const pendiente = (compras ?? []).reduce((s, c) => s + Number(c.total) - Number(c.pagado), 0);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-10">
      <div><p className="text-sm text-suave">Portal de proveedores de {n.nombre}</p><h1 className="text-4xl">{p.nombre}</h1></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="tarjeta p-5"><p className="etiqueta">Pendiente por pagarte</p><p className="font-serif text-3xl">{pesos(pendiente)}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Pedidos por entregar</p><p className="font-serif text-3xl">{(compras ?? []).filter((c) => c.estado === 'pedida').length}</p></div>
      </div>
      <section className="tarjeta p-5"><h2 className="text-xl">Pedidos</h2>
        <ul className="mt-2 divide-y divide-borde text-sm">{(compras ?? []).map((c) => (
          <li key={c.id} className="py-2"><div className="flex justify-between"><b>Pedido {c.numero} · {c.fecha}</b><span className="chip">{c.estado === 'pedida' ? 'por entregar' : 'recibido'}</span></div>
            <p className="text-suave">{(c.items as { nombre: string; cantidad: number }[]).map((i) => `${i.cantidad} × ${i.nombre}`).join(', ')}</p>
            <p>Total {pesos(Number(c.total))} · pagado {pesos(Number(c.pagado))}{c.vence ? ` · pago antes del ${c.vence}` : ''}</p></li>))}</ul></section>
      <section className="tarjeta p-5"><h2 className="text-xl">Pagos recibidos</h2>
        <ul className="mt-2 space-y-1 text-sm">{misPagos.map((x, i) => <li key={i}>{x.fecha} · {pesos(Number(x.valor))} · {x.metodo} · pedido {(compras ?? []).find((c) => c.id === x.compra_id)?.numero}</li>)}</ul>
        {!misPagos.length && <p className="text-sm text-suave">Aún no hay pagos.</p>}</section>
    </main>
  );
}
