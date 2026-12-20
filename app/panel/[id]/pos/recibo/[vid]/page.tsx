import Link from 'next/link';
import { notFound } from 'next/navigation';
import { guardia } from '@/lib/guardia';
import { METODOS, numeroVenta, type ItemVenta, type Pago } from '@/lib/pos';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Imprimir from '@/components/Imprimir';

// Recibo de la venta (soporte interno; la factura electrónica se emite aparte)
export default async function Recibo({ params }: { params: Promise<{ id: string; vid: string }> }) {
  const { id, vid } = await params;
  const { sb, activo, negocio } = await guardia(id, 'pos');
  if (!activo) return <SinModulo negocioId={id} modulo="pos" />;
  const [{ data: v }, { data: n }] = await Promise.all([
    sb.from('pos_ventas').select('*, sede:sedes(nombre, direccion, telefono)').eq('id', vid).eq('negocio_id', id).maybeSingle(),
    sb.from('negocios').select('nit, razon_social').eq('id', id).maybeSingle(),
  ]);
  if (!v) notFound();
  const sede = v.sede as { nombre: string; direccion: string | null; telefono: string | null } | null;
  return (
    <div className="space-y-4">
      <div className="no-print flex gap-3"><Link href={`/panel/${id}/pos?v=ventas&s=${v.sede_id}`} className="text-sm text-suave">← Ventas</Link><Imprimir texto="Imprimir recibo" /></div>
      <article className="tarjeta mx-auto max-w-xs bg-white p-5 font-mono text-[13px] leading-snug text-slate-900">
        <p className="text-center text-base font-bold">{n?.razon_social || negocio?.nombre}</p>
        {n?.nit && <p className="text-center">NIT {n.nit}</p>}
        <p className="text-center">{sede?.nombre}{sede?.direccion ? ` · ${sede.direccion}` : ''}</p>
        <p className="mt-2 text-center">Recibo {numeroVenta(v.numero)}<br />{new Date(v.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</p>
        {v.estado === 'anulada' && <p className="mt-2 border border-slate-900 p-1 text-center font-bold">ANULADA: {v.motivo_anulacion}</p>}
        {v.cliente_nombre && <p className="mt-2">Cliente: {v.cliente_nombre}{v.cliente_documento ? ` · ${v.cliente_documento}` : ''}</p>}
        <div className="my-2 border-t border-dashed border-slate-500" />
        {(v.items as ItemVenta[]).map((i, k) => <div key={k}><p>{i.nombre}</p><p className="flex justify-between"><span>{i.cantidad} x {pesos(i.precio)}</span><span>{pesos(i.precio * i.cantidad)}</span></p></div>)}
        <div className="my-2 border-t border-dashed border-slate-500" />
        {Number(v.descuento) > 0 && <><p className="flex justify-between"><span>Subtotal</span><span>{pesos(Number(v.subtotal))}</span></p><p className="flex justify-between"><span>Descuento</span><span>-{pesos(Number(v.descuento))}</span></p></>}
        <p className="flex justify-between text-base font-bold"><span>TOTAL</span><span>{pesos(Number(v.total))}</span></p>
        {(v.pagos as Pago[]).map((p, k) => <p key={k} className="flex justify-between"><span>{METODOS[p.metodo]}</span><span>{pesos(p.valor)}</span></p>)}
        {Number(v.cambio) > 0 && <p className="flex justify-between"><span>Devuelta</span><span>{pesos(Number(v.cambio))}</span></p>}
        <div className="my-2 border-t border-dashed border-slate-500" />
        <p className="text-center text-xs">Precios con IVA incluido. Este recibo es un soporte interno y no reemplaza la factura electrónica.</p>
        <p className="mt-2 text-center">¡Gracias por tu compra!</p>
      </article>
    </div>
  );
}
