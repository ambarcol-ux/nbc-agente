import { revalidatePath } from 'next/cache';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia } from '@/lib/guardia';
import { historial, saldo, type Clausula } from '@/lib/contratos';
import { registrarEnCaja } from '@/lib/caja';
import { registrarPago } from '@/lib/lotes-servidor';
import { registrarPagoAlquiler } from '@/lib/alquiler-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Imprimir from '@/components/Imprimir';
import { DocumentoContrato } from '@/components/DocumentoContrato';

const ruta = (id: string, c: string) => `/panel/${id}/contratos/${c}`;

/** Venta de lote que usa este contrato como promesa, si el negocio tiene ese módulo. */
async function ventaLote(p: NonNullable<Awaited<ReturnType<typeof conModulo>>>, contratoId: string) {
  if (!p.modulos.has('lotes')) return null;
  return (await p.sb.from('ventas_lote').select('id').eq('contrato_id', contratoId).maybeSingle()).data as { id: string } | null;
}

/** Alquiler que usa este contrato. Su valor, sus pagos y su anulación se manejan desde el alquiler. */
async function alquilerDe(p: NonNullable<Awaited<ReturnType<typeof conModulo>>>, contratoId: string) {
  if (!p.modulos.has('alquiler')) return null;
  return (await p.sb.from('alquileres').select('id').eq('contrato_id', contratoId).maybeSingle()).data as { id: string } | null;
}

async function editar(negocioId: string, contratoId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'contratos');
  if (!p) return;
  const { data: c } = await p.sb.from('contratos').select('estado').eq('id', contratoId).eq('negocio_id', negocioId).single();
  if (!c || c.estado === 'firmado' || c.estado === 'anulado') return; // un contrato firmado no se cambia
  const titulos = f.getAll('titulo').map(String), textos = f.getAll('texto').map(String);
  const clausulas: Clausula[] = titulos.map((t, i) => ({ titulo: t.trim(), texto: (textos[i] ?? '').trim() })).filter((x) => x.titulo || x.texto);
  // En una venta de lote el valor sale del plan de cuotas y no se cambia aquí
  const lote = await ventaLote(p, contratoId) ?? await alquilerDe(p, contratoId);
  await p.sb.from('contratos').update({ cuerpo: String(f.get('cuerpo')), clausulas, ...(lote ? {} : { valor: Number(f.get('valor')) || 0 }) }).eq('id', contratoId);
  await historial(p.sb, negocioId, contratoId, 'Editado', `${clausulas.length} cláusulas`);
  revalidatePath(ruta(negocioId, contratoId));
}

async function estado(negocioId: string, contratoId: string, nuevo: 'enviado' | 'anulado' | 'borrador') {
  'use server';
  const p = await conModulo(negocioId, 'contratos');
  if (!p) return;
  const { data: c } = await p.sb.from('contratos').select('estado').eq('id', contratoId).eq('negocio_id', negocioId).single();
  if (!c || c.estado === 'firmado' && nuevo !== 'anulado') return;
  if (nuevo === 'anulado' && (await ventaLote(p, contratoId) || await alquilerDe(p, contratoId))) return; // se anula desde Lotes o Alquiler, para liberar lo apartado
  await p.sb.from('contratos').update({ estado: nuevo }).eq('id', contratoId);
  await historial(p.sb, negocioId, contratoId, nuevo === 'enviado' ? 'Enviado a firmar' : nuevo === 'anulado' ? 'Anulado' : 'Vuelve a borrador');
  revalidatePath(ruta(negocioId, contratoId));
}

async function abonar(negocioId: string, contratoId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'contratos');
  if (!p) return;
  const valor = Number(f.get('valor')) || 0, metodo = String(f.get('metodo') || 'efectivo');
  if (valor <= 0) return;
  const { data: c } = await p.sb.from('contratos').select('numero, cliente_nombre, sede_id, estado').eq('id', contratoId).eq('negocio_id', negocioId).single();
  if (!c || c.estado === 'anulado') return;
  const lote = await ventaLote(p, contratoId);
  if (lote) {
    await registrarPago(p.sb, negocioId, p.modulos, lote.id, { valor, metodo, nota: String(f.get('nota') || '') || null });
    revalidatePath(ruta(negocioId, contratoId));
    return;
  }
  const alquiler = await alquilerDe(p, contratoId);
  if (alquiler) {
    await registrarPagoAlquiler(p.sb, negocioId, p.modulos, alquiler.id, { tipo: 'abono', valor, metodo, nota: String(f.get('nota') || '') || null });
    revalidatePath(ruta(negocioId, contratoId));
    return;
  }
  const { data: a } = await p.sb.from('abonos').insert({ negocio_id: negocioId, contrato_id: contratoId, valor, metodo, nota: String(f.get('nota') || '') || null }).select('id').single();
  await historial(p.sb, negocioId, contratoId, 'Abono', `${pesos(valor)} en ${metodo}`);
  // Con Caja y finanzas el abono entra solo a la caja del día
  await registrarEnCaja(p.sb, negocioId, p.modulos.has('caja'), { tipo: 'ingreso', categoria: 'Contratos', valor, metodo: ['efectivo', 'transferencia', 'tarjeta'].includes(metodo) ? metodo : 'otro', sede_id: c.sede_id, descripcion: `Abono contrato ${c.numero} · ${c.cliente_nombre}`, origen: 'abono', origen_id: a?.id });
  revalidatePath(ruta(negocioId, contratoId));
}

export default async function Contrato({ params }: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await params;
  const { sb, activo, negocio, modulos } = await guardia(id, 'contratos');
  if (!activo) return <SinModulo negocioId={id} modulo="contratos" />;
  const [{ data: c }, { data: abonos }, { data: hist }] = await Promise.all([
    sb.from('contratos').select('*').eq('id', cid).eq('negocio_id', id).maybeSingle(),
    sb.from('abonos').select('*').eq('contrato_id', cid).order('fecha'),
    sb.from('historial_contrato').select('*').eq('contrato_id', cid).order('created_at', { ascending: false }),
  ]);
  if (!c) notFound();
  const { data: lote } = modulos.has('lotes') ? await sb.from('ventas_lote').select('id').eq('contrato_id', cid).maybeSingle() : { data: null };
  const { data: alq } = modulos.has('alquiler') ? await sb.from('alquileres').select('id, numero').eq('contrato_id', cid).maybeSingle() : { data: null };
  const editable = c.estado === 'borrador' || c.estado === 'enviado';
  const enlace = `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/firmar/${c.token_firma}`;
  const wa = String(c.cliente_telefono ?? '').replace(/\D/g, '');
  const pendiente = saldo(c.valor, abonos ?? []);
  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center gap-3">
        <Link href={`/panel/${id}/contratos`} className="text-sm text-suave">← Contratos</Link>
        <h1 className="mr-auto text-3xl">Contrato {c.numero} · {c.cliente_nombre}</h1>
        {lote && <Link href={`/panel/${id}/lotes/venta/${lote.id}`} className="text-sm underline">Ver venta del lote</Link>}
        {alq && <Link href={`/panel/${id}/alquiler/${alq.id}`} className="text-sm underline">Ver alquiler {alq.numero}</Link>}
        <span className="chip">{c.estado}</span>
        <Imprimir texto="Descargar PDF" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <DocumentoContrato negocio={negocio?.nombre ?? ''} c={c} abonos={abonos ?? []} />
          {editable && (
            <form action={editar.bind(null, id, cid)} className="no-print tarjeta space-y-3 p-5">
              <h2 className="text-xl">Editar antes de firmar</h2>
              <label className="block"><span className="etiqueta">Texto</span><textarea name="cuerpo" defaultValue={c.cuerpo} rows={8} className="campo text-sm" /></label>
              {!lote && !alq && <label className="block"><span className="etiqueta">Valor total</span><input name="valor" type="number" defaultValue={c.valor} className="campo" /></label>}
              {[...(c.clausulas as Clausula[]), { titulo: '', texto: '' }].map((k, i) => (
                <div key={i} className="grid gap-1"><input name="titulo" defaultValue={k.titulo} placeholder="Cláusula nueva" className="campo text-sm font-medium" /><textarea name="texto" defaultValue={k.texto} rows={2} className="campo text-sm" /></div>
              ))}
              <button className="boton boton-linea">Guardar cambios</button>
            </form>
          )}
        </div>
        <aside className="no-print space-y-4">
          <section className="tarjeta p-5">
            <h2 className="text-xl">Firma</h2>
            {c.estado === 'firmado' ? <p className="mt-2 text-sm">Firmado el {new Date(c.firmado_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}.</p> : <>
              <p className="mt-2 text-sm text-suave">El cliente firma con el dedo desde su celular. Queda la imagen de la firma, la fecha, la IP y el dispositivo.</p>
              <p className="mt-2 break-all text-xs">{enlace}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {c.estado === 'borrador' && <form action={estado.bind(null, id, cid, 'enviado')}><button className="boton boton-primario text-sm">Listo para firmar</button></form>}
                {c.estado === 'enviado' && wa && <a target="_blank" href={`https://wa.me/${wa.length === 10 ? '57' + wa : wa}?text=${encodeURIComponent(`Hola ${c.cliente_nombre}, aquí puedes revisar y firmar tu contrato: ${enlace}`)}`} className="boton boton-primario text-sm">Enviar por WhatsApp</a>}
                {c.estado === 'enviado' && <Link href={`/firmar/${c.token_firma}`} target="_blank" className="boton boton-linea text-sm">Firmar aquí</Link>}
              </div></>}
            {c.estado !== 'anulado' && !lote && !alq && <form action={estado.bind(null, id, cid, 'anulado')} className="mt-3"><button className="text-xs text-suave underline">Anular contrato</button></form>}
          </section>
          <section className="tarjeta p-5">
            <h2 className="text-xl">Abonos</h2>
            <p className="text-sm">Saldo: <b>{pesos(pendiente)}</b> de {pesos(Number(c.valor))}</p>
            <ul className="mt-2 space-y-1 text-sm">{(abonos ?? []).map((a) => <li key={a.id} className="flex justify-between"><span>{a.fecha} · {a.metodo}</span><span>{pesos(Number(a.valor))}</span></li>)}</ul>
            {c.estado !== 'anulado' && pendiente > 0 && <form action={abonar.bind(null, id, cid)} className="mt-3 grid gap-2">
              <input name="valor" type="number" min={1} max={pendiente} required placeholder="Valor" className="campo" />
              <select name="metodo" className="campo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option><option value="otro">Otro</option></select>
              <input name="nota" placeholder="Nota" className="campo" />
              <button className="boton boton-linea text-sm">Registrar abono</button>
            </form>}
          </section>
          <section className="tarjeta p-5">
            <h2 className="text-xl">Historial</h2>
            <ul className="mt-2 space-y-1 text-xs">{(hist ?? []).map((h) => <li key={h.id}><b>{h.evento}</b>{h.detalle ? ` · ${h.detalle}` : ''} <span className="text-suave">· {new Date(h.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</span></li>)}</ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
