import Link from 'next/link';
import { notFound } from 'next/navigation';
import { guardia } from '@/lib/guardia';
import { hoyBogota } from '@/lib/lotes';
import { cargarVentas } from '@/lib/lotes-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Imprimir from '@/components/Imprimir';
import { anular, confirmar, pagar } from '../../acciones';

const TIPO = { separacion: 'Separación', inicial: 'Cuota inicial', cuota: 'Cuota' };

// Una venta de lote: plan de pagos, abonos, promesa y comisiones
export default async function VentaDeLote({ params, searchParams }: { params: Promise<{ id: string; vid: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id, vid } = await params;
  const { error } = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'lotes');
  if (!activo) return <SinModulo negocioId={id} modulo="lotes" />;
  const v = (await cargarVentas(sb, id)).find((x) => x.id === vid);
  if (!v) notFound();
  const { data: als } = v.comisiones.length && modulos.has('aliados') ? await sb.from('aliados').select('id, nombre').in('id', v.comisiones.map((c) => c.aliado_id)) : { data: [] as { id: string; nombre: string }[] };
  const c = v.cartera, vigente = v.estado !== 'anulada';
  let k = 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3"><Link href={`/panel/${id}/lotes?v=ventas`} className="no-print text-sm text-suave">← Ventas</Link><h1 className="mr-auto text-3xl">Lote {v.lote} · {v.cliente}</h1><span className="chip">{v.estado}</span><Imprimir texto="Estado de cuenta en PDF" /></div>
      {error && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{error}</p>}
      {!vigente && <p className="tarjeta p-3 text-sm">Venta anulada: {v.motivo_anulacion}.{c.pagado > 0 ? ` El cliente había pagado ${pesos(c.pagado)}; si le devuelves dinero, regístralo como gasto en Caja.` : ''}</p>}
      <div className="grid gap-4 sm:grid-cols-4">{[['Precio del lote', v.precio], ['Total del plan', c.total], ['Pagado', c.pagado], ['Saldo', c.saldo]].map(([t, x]) => <div key={t} className="tarjeta p-5"><p className="etiqueta">{t}</p><p className="font-serif text-2xl">{pesos(Number(x))}</p></div>)}</div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <section className="tarjeta min-w-0 overflow-x-auto p-5"><h2 className="text-xl">Plan de pagos</h2>{c.mora > 0 && vigente && <p className="text-sm text-red-500">En mora por {pesos(c.mora)}, hace {c.diasMora} días.</p>}
          <table className="mt-2 w-full min-w-[480px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Concepto</th><th>Vence</th><th>Valor</th><th>Pagado</th><th>Estado</th></tr></thead>
            <tbody>{c.cuotas.map((x) => <tr key={x.id} className="border-t border-borde"><td className="py-1.5">{TIPO[x.tipo]}{x.tipo === 'cuota' ? ` ${++k}` : ''}</td><td>{x.vence}</td><td>{pesos(x.valor)}</td><td>{x.pagado ? pesos(x.pagado) : '—'}</td><td className={x.estado === 'vencida' && vigente ? 'text-red-500' : x.estado === 'pagada' ? 'text-exito' : 'text-suave'}>{x.estado}</td></tr>)}</tbody></table>
        </section>
        <aside className="no-print space-y-4">
          {vigente && c.saldo > 0 && <form action={pagar.bind(null, id, vid)} className="tarjeta grid gap-2 p-5"><h2 className="text-xl">Registrar pago</h2>
            <label><span className="etiqueta">Valor</span><input name="valor" type="number" min={1} max={c.saldo} defaultValue={c.mora || c.proxima?.falta} required className="campo" /></label>
            <label><span className="etiqueta">Medio</span><select name="metodo" className="campo"><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="otro">Otro</option></select></label>
            <label><span className="etiqueta">Fecha</span><input name="fecha" type="date" max={hoyBogota()} defaultValue={hoyBogota()} className="campo" /></label>
            <label><span className="etiqueta">Nota</span><input name="nota" className="campo" /></label>
            <button className="boton boton-primario">Guardar pago</button><p className="text-xs text-suave">{modulos.has('caja') ? 'Entra a la caja y libera la comisión que corresponda.' : 'Libera la comisión que corresponda.'}</p></form>}
          <section className="tarjeta space-y-2 p-5 text-sm"><h2 className="text-xl">Promesa</h2>
            <p>{v.firmada ? 'Firmada por el cliente.' : v.contratoAnulado ? 'Anulada.' : 'Sin firmar. Revísala y envíala al cliente por WhatsApp.'}</p>
            {v.contrato_id && <Link href={`/panel/${id}/contratos/${v.contrato_id}`} className="boton boton-linea text-sm">Ver promesa</Link>}
            {v.estado === 'separada' && <><p className="text-suave">Separado hasta el {v.separada_hasta}. Se confirma solo al firmar o al completar la cuota inicial.</p><form action={confirmar.bind(null, id, vid)}><button className="text-sm underline">Confirmar la venta ya</button></form></>}
            {v.contacto_id && <Link href={`/panel/${id}/conversaciones?c=${v.contacto_id}`} className="block underline">Ver en el CRM</Link>}</section>
          <section className="tarjeta p-5 text-sm"><h2 className="text-xl">Comisiones</h2>{v.comisiones.map((x) => <div key={x.id} className="mt-2"><p className="flex justify-between font-medium"><span>{(als ?? []).find((a) => a.id === x.aliado_id)?.nombre ?? 'Vendedor'}</span><span>{pesos(x.valor)}</span></p><p className="text-xs text-suave">{x.detalle}</p><p className="text-xs">Ya ganada {pesos(x.liberado)} · pagada {pesos(x.pagado)}</p></div>)}{!v.comisiones.length && <p className="text-suave">Venta sin vendedor.</p>}</section>
          {vigente && <details className="tarjeta p-5 text-sm"><summary className="cursor-pointer">Anular la venta</summary><form action={anular.bind(null, id, vid)} className="mt-2 grid gap-2"><p className="text-suave">El lote vuelve a estar disponible, la promesa se anula y no se libera más comisión. No se puede deshacer.</p><input name="motivo" required placeholder="Motivo" className="campo" /><button className="boton boton-linea text-sm">Anular venta</button></form></details>}
        </aside>
      </div>
    </div>
  );
}
