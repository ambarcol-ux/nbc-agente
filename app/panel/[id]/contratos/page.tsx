import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { conModulo, siguienteNumero } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { CLAUSULAS_BASE, PLANTILLA_BASE, VARIABLES, llenar, saldo, historial, type Clausula } from '@/lib/contratos';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/contratos`;
const clausulasDe = (t: string): Clausula[] => t.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => { const [titulo, ...r] = b.split('\n'); return { titulo: titulo.replace(/:$/, ''), texto: r.join(' ').trim() }; });

async function guardarPlantilla(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'contratos');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || 'Contrato'), cuerpo: String(f.get('cuerpo') || PLANTILLA_BASE), clausulas: clausulasDe(String(f.get('clausulas') || '')) };
  if (id) await p.sb.from('plantillas_contrato').update(fila).eq('id', id).eq('negocio_id', negocioId);
  else await p.sb.from('plantillas_contrato').insert({ ...fila, negocio_id: negocioId });
  revalidatePath(ruta(negocioId));
}

async function crearContrato(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'contratos');
  if (!p) return;
  const { data: pl } = await p.sb.from('plantillas_contrato').select('id, cuerpo, clausulas').eq('id', String(f.get('plantilla_id') || '')).eq('negocio_id', negocioId).maybeSingle();
  const numero = await siguienteNumero(p.sb, 'contratos', negocioId);
  const valor = Number(f.get('valor')) || 0;
  const datos = { cliente_nombre: String(f.get('cliente_nombre') || '').trim(), cliente_documento: String(f.get('cliente_documento') || '') || null, cliente_telefono: String(f.get('cliente_telefono') || '') || null, cliente_correo: String(f.get('cliente_correo') || '') || null, detalle: String(f.get('detalle') || '') || null };
  if (!datos.cliente_nombre) return;
  const cuerpo = llenar(pl?.cuerpo ?? PLANTILLA_BASE, {
    negocio: p.negocio.nombre, cliente: datos.cliente_nombre, documento: datos.cliente_documento ?? '', telefono: datos.cliente_telefono ?? '', correo: datos.cliente_correo ?? '',
    detalle: datos.detalle ?? '', valor: pesos(valor), fecha: new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long' }), numero: String(numero),
  });
  const { data: c } = await p.sb.from('contratos').insert({ ...datos, negocio_id: negocioId, numero, valor, cuerpo, clausulas: (pl?.clausulas as Clausula[] | undefined) ?? CLAUSULAS_BASE, plantilla_id: pl?.id ?? null, sede_id: String(f.get('sede_id') || '') || null }).select('id').single();
  if (c) { await historial(p.sb, negocioId, c.id, 'Creado', `Valor ${pesos(valor)}`); redirect(`${ruta(negocioId)}/${c.id}`); }
}

// Contratos con firma digital, abonos, cláusulas editables e historial
export default async function Contratos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ estado?: string }> }) {
  const { id } = await params;
  const { estado } = await searchParams;
  const { sb, activo } = await guardia(id, 'contratos');
  if (!activo) return <SinModulo negocioId={id} modulo="contratos" />;
  let q = sb.from('contratos').select('id, numero, cliente_nombre, valor, estado, created_at, firmado_at').eq('negocio_id', id).order('numero', { ascending: false }).limit(200);
  if (estado) q = q.eq('estado', estado);
  const [{ data: contratos }, { data: abonos }, { data: plantillas }, sedes] = await Promise.all([
    q, sb.from('abonos').select('contrato_id, valor').eq('negocio_id', id), sb.from('plantillas_contrato').select('*').eq('negocio_id', id).order('nombre'), sedesDe(sb, id),
  ]);
  const deC = (c: string) => (abonos ?? []).filter((a) => a.contrato_id === c);
  const porCobrar = (contratos ?? []).filter((c) => c.estado !== 'anulado').reduce((s, c) => s + saldo(c.valor, deC(c.id)), 0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-3xl">Contratos y firma</h1>
        <nav className="flex gap-1 text-sm">{[['', 'Todos'], ['borrador', 'Borradores'], ['enviado', 'Por firmar'], ['firmado', 'Firmados'], ['anulado', 'Anulados']].map(([k, v]) => <Link key={k} href={k ? `?estado=${k}` : '?'} className={`rounded-lg px-3 py-1.5 ${estado === k || (!estado && !k) ? 'bg-primario text-white' : 'text-suave'}`}>{v}</Link>)}</nav>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="etiqueta">Contratos</p><p className="font-serif text-3xl">{contratos?.length ?? 0}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Por firmar</p><p className="font-serif text-3xl">{(contratos ?? []).filter((c) => c.estado === 'enviado').length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Saldo por cobrar</p><p className="font-serif text-3xl">{pesos(porCobrar)}</p></div>
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-suave"><tr><th className="py-2">N.º</th><th>Cliente</th><th>Valor</th><th>Abonado</th><th>Saldo</th><th>Estado</th></tr></thead>
          <tbody>{(contratos ?? []).map((c) => { const ab = deC(c.id).reduce((s, a) => s + Number(a.valor), 0); return (
            <tr key={c.id} className="border-t border-borde"><td className="py-2"><Link href={`${ruta(id)}/${c.id}`} className="font-medium underline">{c.numero}</Link></td><td>{c.cliente_nombre}</td><td>{pesos(Number(c.valor))}</td><td>{pesos(ab)}</td><td>{pesos(saldo(c.valor, deC(c.id)))}</td><td><span className="chip">{c.estado}</span></td></tr>); })}</tbody>
        </table>
        {!contratos?.length && <p className="text-sm text-suave">Aún no hay contratos.</p>}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={crearContrato.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Contrato nuevo</h2>
          <label className="sm:col-span-2"><span className="etiqueta">Plantilla</span><select name="plantilla_id" className="campo"><option value="">Contrato base</option>{(plantillas ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
          <label><span className="etiqueta">Cliente</span><input name="cliente_nombre" required className="campo" /></label>
          <label><span className="etiqueta">Documento</span><input name="cliente_documento" className="campo" /></label>
          <label><span className="etiqueta">Celular</span><input name="cliente_telefono" className="campo" /></label>
          <label><span className="etiqueta">Correo</span><input name="cliente_correo" type="email" className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">Qué se contrata</span><textarea name="detalle" className="campo" placeholder="Alquiler de vestido de gala talla 8 para el 14 de febrero, con arreglo de bota" /></label>
          <label><span className="etiqueta">Valor total</span><input name="valor" type="number" min={0} className="campo" /></label>
          <label><span className="etiqueta">Sede</span><select name="sede_id" className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
          <button className="boton boton-primario">Crear y revisar</button>
        </form>
        <section className="tarjeta space-y-4 p-5">
          <h2 className="text-xl">Plantillas</h2>
          <p className="text-xs text-suave">Variables: {VARIABLES.map((v) => `{{${v}}}`).join(' ')}. Cláusulas: título en la primera línea y el texto debajo, separadas por una línea en blanco.</p>
          {[...(plantillas ?? []), { id: '', nombre: '', cuerpo: PLANTILLA_BASE, clausulas: CLAUSULAS_BASE }].map((p) => (
            <details key={p.id || 'nueva'} open={!p.id && !plantillas?.length}><summary className="cursor-pointer text-sm font-medium">{p.nombre || 'Plantilla nueva'}</summary>
              <form action={guardarPlantilla.bind(null, id)} className="mt-2 grid gap-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="nombre" defaultValue={p.nombre} placeholder="Alquiler de vestido" required className="campo" />
                <textarea name="cuerpo" defaultValue={p.cuerpo} rows={7} className="campo font-mono text-xs" />
                <textarea name="clausulas" defaultValue={(p.clausulas as Clausula[]).map((c) => `${c.titulo}\n${c.texto}`).join('\n\n')} rows={7} className="campo text-xs" />
                <button className="boton boton-linea text-sm">Guardar plantilla</button>
              </form></details>
          ))}
        </section>
      </div>
    </div>
  );
}
