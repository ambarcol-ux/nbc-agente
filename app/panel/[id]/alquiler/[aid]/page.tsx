import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cuentas, diasTarde, situacion, type Pago } from '@/lib/alquiler';
import { configAlquiler } from '@/lib/alquiler-servidor';
import { fotosDe } from '@/lib/catalogos';
import { guardia } from '@/lib/guardia';
import { hoyBogota } from '@/lib/lotes';
import { pesos } from '@/lib/planes';
import BotonConfirmar from '@/components/BotonConfirmar';
import Firma from '@/components/Firma';
import SinModulo from '@/components/SinModulo';
import * as acc from '../acciones';

const TIPO = { abono: 'Abono', garantia: 'Garantía recibida', garantia_devuelta: 'Garantía devuelta' };
const larga = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

function Cobro({ accion, titulo, max }: { accion: (f: FormData) => Promise<void>; titulo: string; max: number }) {
  return <form action={accion} className="mt-3 grid grid-cols-2 gap-2 border-t border-borde pt-3">
    <p className="col-span-2 text-sm font-medium">{titulo}</p>
    <input name="valor" type="number" min={1} max={max} defaultValue={max} required aria-label="Valor" className="campo" />
    <select name="metodo" aria-label="Medio de pago" className="campo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option><option value="otro">Otro</option></select>
    <button className="boton boton-linea col-span-2 text-sm">Registrar</button>
  </form>;
}

// Un alquiler de principio a fin: contrato, dinero, entrega, devolución y garantía
export default async function DetalleAlquiler({ params, searchParams }: { params: Promise<{ id: string; aid: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id, aid } = await params;
  const { error } = await searchParams;
  const { sb, activo, modulos } = await guardia(id, 'alquiler');
  if (!activo) return <SinModulo negocioId={id} modulo="alquiler" />;
  const [{ data: a }, { data: rs }, { data: ps }, c] = await Promise.all([
    sb.from('alquileres').select('*, sede:sedes(nombre)').eq('id', aid).eq('negocio_id', id).maybeSingle(),
    sb.from('reservas_articulo').select('id, cantidad, precio, estado, hasta, producto:productos(nombre, sku, talla, color, foto_url, fotos)').eq('alquiler_id', aid).order('created_at'),
    sb.from('alquiler_pagos').select('*').eq('alquiler_id', aid).order('created_at'),
    configAlquiler(sb, id),
  ]);
  if (!a) notFound();
  const { data: ct } = a.contrato_id && modulos.has('contratos') ? await sb.from('contratos').select('id, numero, estado, token_firma').eq('id', a.contrato_id).maybeSingle() : { data: null };
  const { data: fac } = modulos.has('facturacion') ? await sb.from('documentos_electronicos').select('numero, estado').eq('alquiler_id', aid).eq('tipo', 'factura').limit(1).maybeSingle() : { data: null };
  const hoy = hoyBogota(), k = cuentas(a, (ps ?? []) as Pago[]), s = situacion(a, hoy), tarde = a.estado === 'entregado' ? diasTarde(a.devolucion, hoy) : 0;
  const wa = String(a.cliente_telefono ?? '').replace(/\D/g, ''), enlace = ct ? `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/firmar/${ct.token_firma}` : '';
  const items = (rs ?? []).map((r) => ({ ...r, p: r.producto as unknown as { nombre: string; sku: string | null; talla: string | null; color: string | null; foto_url: string | null; fotos: string[] | null } | null }));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/panel/${id}/alquiler`} className="text-sm text-suave">← Alquiler</Link>
        <h1 className="mr-auto text-3xl">Alquiler {a.numero} · {a.cliente_nombre}</h1>
        <span className={`chip ${s.alerta ? 'text-red-500' : ''}`}>{s.texto}</span>
      </div>
      {error && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <section className="tarjeta p-5">
            <div className="grid gap-3 text-sm sm:grid-cols-3">{[['Entrega', a.entrega], ['Evento', a.fecha_evento], ['Devolución', a.devolucion]].map(([t, f]) => <div key={t}><p className="etiqueta">{t}</p><p className="font-semibold">{larga(f)}</p></div>)}</div>
            <p className="mt-3 text-sm text-suave">{[a.ocasion, (a.sede as { nombre: string } | null)?.nombre, a.cliente_documento, a.cliente_telefono, a.cliente_correo].filter(Boolean).join(' · ')}</p>
            <ul className="mt-4 space-y-3">{items.map((r) => { const foto = r.p && fotosDe(r.p)[0]; return <li key={r.id} className="flex items-center gap-3 border-t border-borde pt-3 text-sm">
              {foto ? <img src={foto} alt="" className="h-20 w-16 rounded-lg object-cover" /> : <span className="grid h-20 w-16 place-items-center rounded-lg bg-primario-suave font-serif text-xl text-primario-oscuro">{r.p?.nombre[0]}</span>}
              <span className="mr-auto"><b>{Number(r.cantidad) > 1 ? `${r.cantidad} × ` : ''}{r.p?.nombre}</b><span className="block text-xs text-suave">{[r.p?.sku, r.p?.talla && `talla ${r.p.talla}`, r.p?.color].filter(Boolean).join(' · ')}</span></span>
              <span>{pesos(Number(r.precio) * Number(r.cantidad))}</span>
              {r.estado === 'lavanderia' && <form action={acc.lavado.bind(null, id, `/${aid}`, r.id)}><button className="boton boton-linea py-1 text-xs">Lavado listo</button></form>}</li>; })}</ul>
            {(a.medidas || a.arreglos || a.nota) && <div className="mt-4 space-y-1 border-t border-borde pt-3 text-sm">{a.medidas && <p><b>Medidas:</b> {a.medidas}</p>}{a.arreglos && <div className="flex flex-wrap items-center gap-2"><p><b>Arreglos:</b> {a.arreglos}</p>{a.arreglos_estado === 'pendiente' ? <form action={acc.arreglosListos.bind(null, id, `/${aid}`, aid)}><button className="boton boton-linea py-1 text-xs">Marcar listos</button></form> : <span className="chip">listos</span>}</div>}{a.nota && <p><b>Nota:</b> {a.nota}</p>}</div>}
          </section>

          {a.estado === 'reservado' && <form action={acc.entregar.bind(null, id, aid)} className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
            <h2 className="text-xl sm:col-span-2">Entregar</h2>
            <label><span className="etiqueta">Quién recibe</span><input name="recibe_nombre" defaultValue={a.cliente_nombre} required className="campo" /></label>
            <label><span className="etiqueta">Documento</span><input name="recibe_documento" defaultValue={a.cliente_documento ?? ''} className="campo" /></label>
            <label className="sm:col-span-2"><span className="etiqueta">Cómo se entrega</span><textarea name="entrega_nota" rows={2} placeholder="En perfecto estado, con funda, gancho y velo" className="campo" /></label>
            <div className="sm:col-span-2"><Firma /></div>
            {(k.saldo > 0 || k.faltaGarantia > 0) && <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="con_saldo" className="mt-1" />Entregar aunque falte {[k.saldo > 0 && `saldo de ${pesos(k.saldo)}`, k.faltaGarantia > 0 && `garantía de ${pesos(k.faltaGarantia)}`].filter(Boolean).join(' y ')}</label>}
            {ct && ct.estado !== 'firmado' && <p className="text-sm text-red-500 sm:col-span-2">El cliente todavía no ha firmado el contrato.</p>}
            <button className="boton boton-primario">Registrar entrega</button>
          </form>}

          {a.estado === 'entregado' && <form action={acc.recibir.bind(null, id, aid)} className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
            <h2 className="text-xl sm:col-span-2">Recibir la devolución</h2>
            <label><span className="etiqueta">Cobro por retraso{tarde ? ` (${tarde} ${tarde === 1 ? 'día' : 'días'})` : ''}</span><input name="multa" type="number" min={0} defaultValue={tarde * c.multa_dia} className="campo" /></label>
            <label><span className="etiqueta">Cobro por daños</span><input name="dano" type="number" min={0} defaultValue={0} className="campo" /></label>
            <label className="sm:col-span-2"><span className="etiqueta">Cómo vuelve</span><textarea name="devolucion_nota" rows={2} placeholder="Completo, con una mancha en el ruedo" className="campo" /></label>
            <fieldset className="text-sm sm:col-span-2"><legend className="etiqueta">Marca lo que vuelve dañado: sale de circulación hasta repararlo. Lo demás pasa a lavandería.</legend>{items.map((r) => <label key={r.id} className="mt-1 flex gap-2"><input type="checkbox" name="reparar" value={r.id} />{r.p?.nombre}</label>)}</fieldset>
            <p className="text-xs text-suave sm:col-span-2">Los cobros salen primero de la garantía ({pesos(k.enPoder)}). Lo que no alcance queda como saldo del cliente.</p>
            <button className="boton boton-primario">Registrar devolución</button>
          </form>}

          {(a.entregado_at || a.devuelto_el || a.motivo_cancelacion) && <section className="tarjeta space-y-3 p-5 text-sm">
            {a.entregado_at && <div><h2 className="text-xl">Entrega</h2><p>Recibió {a.recibe_nombre}{a.recibe_documento ? ` (${a.recibe_documento})` : ''} el {new Date(a.entregado_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })} {a.entrega_nota}</p>{a.entrega_firma && <img src={a.entrega_firma} alt="Firma de quien recibió" className="mt-2 h-20 rounded-lg border border-borde bg-white" />}</div>}
            {a.devuelto_el && <div><h2 className="text-xl">Devolución</h2><p>Volvió el {larga(a.devuelto_el)}. {a.devolucion_nota}</p></div>}
            {a.motivo_cancelacion && <p><b>Cancelado:</b> {a.motivo_cancelacion}</p>}
          </section>}
        </div>

        <aside className="space-y-4">
          <section className="tarjeta p-5"><h2 className="text-xl">Dinero</h2>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-1 text-sm">
              <dt>Alquiler</dt><dd>{pesos(Number(a.valor))}</dd>
              {k.cargos > 0 && <><dt>Retraso y daños</dt><dd>{pesos(k.cargos)}</dd></>}
              {k.retenida > 0 && <><dt>Descontado de la garantía</dt><dd>-{pesos(k.retenida)}</dd></>}
              <dt>Abonado</dt><dd>-{pesos(k.abonado)}</dd><dt className="font-semibold">Saldo</dt><dd className="font-semibold">{pesos(k.saldo)}</dd>
              <dt className="mt-2">Garantía en tu poder</dt><dd className="mt-2">{pesos(k.enPoder)}</dd></dl>
            {k.saldo > 0 && <Cobro accion={acc.pagar.bind(null, id, aid, 'abono')} titulo="Registrar abono" max={k.saldo} />}
            {k.faltaGarantia > 0 && <Cobro accion={acc.pagar.bind(null, id, aid, 'garantia')} titulo="Recibir garantía" max={k.faltaGarantia} />}
            {k.porDevolver > 0 && <Cobro accion={acc.pagar.bind(null, id, aid, 'garantia_devuelta')} titulo="Devolver garantía" max={k.porDevolver} />}
            {!!ps?.length && <ul className="mt-3 space-y-1 border-t border-borde pt-3 text-xs">{ps.map((p) => <li key={p.id} className="flex justify-between"><span>{p.fecha} · {TIPO[p.tipo as keyof typeof TIPO]} · {p.metodo}</span><span>{pesos(Number(p.valor))}</span></li>)}</ul>}
          </section>
          {ct && <section className="tarjeta p-5 text-sm"><h2 className="text-xl">Contrato</h2><p className="mt-1"><Link href={`/panel/${id}/contratos/${ct.id}`} className="underline">Contrato {ct.numero}</Link> <span className="chip ml-1">{ct.estado === 'enviado' ? 'por firmar' : ct.estado}</span></p>
            {ct.estado === 'enviado' && <div className="mt-3 flex flex-wrap gap-2">{wa && <a target="_blank" href={`https://wa.me/${wa.length === 10 ? '57' + wa : wa}?text=${encodeURIComponent(`Hola ${a.cliente_nombre}, aquí puedes revisar y firmar tu contrato de alquiler: ${enlace}`)}`} className="boton boton-primario text-sm">Enviar por WhatsApp</a>}<Link href={`/firmar/${ct.token_firma}`} target="_blank" className="boton boton-linea text-sm">Firmar aquí</Link></div>}</section>}
          {modulos.has('facturacion') && a.estado !== 'cancelado' && <section className="tarjeta p-5 text-sm"><h2 className="text-xl">Factura</h2>{fac ? <p className="mt-1"><Link href={`/panel/${id}/facturacion`} className="underline">{fac.numero ?? 'Borrador'}</Link> <span className="chip ml-1">{fac.estado.replace('_', ' ')}</span></p> : <form action={acc.facturar.bind(null, id, aid)} className="mt-2"><button className="boton boton-linea text-sm">Preparar factura</button><p className="mt-1 text-xs text-suave">Queda en borrador para que revises el IVA antes de enviarla.</p></form>}</section>}
          {a.estado === 'reservado' && <section className="tarjeta p-5"><details><summary className="cursor-pointer text-sm font-medium">Cambiar fechas</summary><form action={acc.cambiarFechas.bind(null, id, aid)} className="mt-2 grid gap-2">
            {[['fecha_evento', 'Evento', a.fecha_evento], ['entrega', 'Entrega', a.entrega], ['devolucion', 'Devolución', a.devolucion]].map(([n, t, d]) => <label key={n}><span className="etiqueta">{t}</span><input type="date" name={n} defaultValue={d} min={hoy} required className="campo" /></label>)}{ct?.estado === 'firmado' && <p className="text-xs text-suave">El contrato firmado conserva las fechas anteriores. El cambio queda en su historial.</p>}<button className="boton boton-linea text-sm">Guardar fechas</button></form></details>
            <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Cancelar alquiler</summary><form action={acc.cancelar.bind(null, id, aid)} className="mt-2 grid gap-2"><input name="motivo" required placeholder="Motivo" className="campo" /><BotonConfirmar pregunta="¿Cancelar este alquiler? Los artículos quedan libres y el contrato se anula." className="boton boton-linea text-sm">Cancelar alquiler</BotonConfirmar><p className="text-xs text-suave">Los abonos quedan registrados. Si devuelves dinero, anótalo en Caja.</p></form></details></section>}
        </aside>
      </div>
    </div>
  );
}
