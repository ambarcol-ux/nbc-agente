import { revalidatePath } from 'next/cache';
import { conModulo, siguienteNumero } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/produccion`;
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

async function crear(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'produccion');
  if (!p) return;
  const { data: n } = await p.sb.from('negocios').select('etapas_produccion').eq('id', negocioId).single();
  const etapas = (n?.etapas_produccion as string[] | null) ?? ['Recibido'];
  const fila = { cliente: String(f.get('cliente') || '').trim(), descripcion: String(f.get('descripcion') || '').trim() };
  if (!fila.cliente || !fila.descripcion) return;
  await p.sb.from('ordenes_trabajo').insert({ ...fila, negocio_id: negocioId, numero: await siguienteNumero(p.sb, 'ordenes_trabajo', negocioId), etapa: etapas[0], responsable: String(f.get('responsable') || '') || null,
    entrega: String(f.get('entrega') || '') || null, valor: Number(f.get('valor')) || 0, sede_id: String(f.get('sede_id') || '') || null });
  revalidatePath(ruta(negocioId));
}

async function mover(negocioId: string, ordenId: string, etapa: string) {
  'use server';
  const p = await conModulo(negocioId, 'produccion');
  if (!p) return;
  await p.sb.from('ordenes_trabajo').update({ etapa }).eq('id', ordenId).eq('negocio_id', negocioId);
  revalidatePath(ruta(negocioId));
}

async function guardarEtapas(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'produccion');
  if (!p) return;
  const etapas = String(f.get('etapas') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (etapas.length >= 2) await p.sb.from('negocios').update({ etapas_produccion: etapas }).eq('id', negocioId);
  revalidatePath(ruta(negocioId));
}

// Órdenes de trabajo por etapas: arreglos, confección u otro proceso propio del negocio
export default async function Produccion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, activo } = await guardia(id, 'produccion');
  if (!activo) return <SinModulo negocioId={id} modulo="produccion" />;
  const [sedes, { data: n }, { data: ordenes }] = await Promise.all([
    sedesDe(sb, id), sb.from('negocios').select('etapas_produccion').eq('id', id).single(),
    sb.from('ordenes_trabajo').select('*').eq('negocio_id', id).order('entrega', { ascending: true }).limit(300),
  ]);
  const etapas = (n?.etapas_produccion as string[] | null) ?? ['Recibido', 'En proceso', 'Listo', 'Entregado'];
  const lista = ordenes ?? [];
  const h = hoy();
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Producción a la medida</h1>
      <div className="grid gap-3 overflow-x-auto" style={{ gridTemplateColumns: `repeat(${etapas.length}, minmax(190px, 1fr))` }}>
        {etapas.map((e, i) => { const col = lista.filter((o) => o.etapa === e); return (
          <section key={e} className="tarjeta p-3">
            <h2 className="text-lg">{e} <span className="text-sm text-suave">· {col.length}</span></h2>
            <ul className="mt-2 space-y-2">{col.map((o) => (
              <li key={o.id} className={`rounded-lg border p-2 text-sm ${o.entrega && o.entrega < h && i < etapas.length - 1 ? 'border-red-400' : 'border-borde'}`}>
                <p className="font-medium">#{o.numero} · {o.cliente}</p><p className="text-xs text-suave">{o.descripcion}</p>
                <p className="text-xs">{o.entrega ? `Entrega ${o.entrega}` : ''}{o.responsable ? ` · ${o.responsable}` : ''}{Number(o.valor) ? ` · ${pesos(Number(o.valor))}` : ''}</p>
                <div className="mt-1 flex gap-2 text-xs">
                  {i > 0 && <form action={mover.bind(null, id, o.id, etapas[i - 1])}><button className="text-suave">← {etapas[i - 1]}</button></form>}
                  {i < etapas.length - 1 && <form action={mover.bind(null, id, o.id, etapas[i + 1])}><button className="underline">{etapas[i + 1]} →</button></form>}
                </div>
              </li>))}</ul>
          </section>); })}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={crear.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Orden nueva</h2>
          <label><span className="etiqueta">Cliente</span><input name="cliente" required className="campo" /></label>
          <label><span className="etiqueta">Responsable</span><input name="responsable" className="campo" /></label>
          <label className="sm:col-span-2"><span className="etiqueta">Qué hay que hacer</span><textarea name="descripcion" required className="campo" placeholder="Ajustar cintura y subir ruedo 3 cm" /></label>
          <label><span className="etiqueta">Entrega</span><input type="date" name="entrega" className="campo" /></label>
          <label><span className="etiqueta">Valor</span><input name="valor" type="number" min={0} className="campo" /></label>
          <label><span className="etiqueta">Sede</span><select name="sede_id" className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
          <div className="flex items-end"><button className="boton boton-primario">Crear orden</button></div>
        </form>
        <form action={guardarEtapas.bind(null, id)} className="tarjeta space-y-3 p-5">
          <h2 className="text-xl">Etapas de tu proceso</h2>
          <label className="block"><span className="etiqueta">Separadas por coma, en orden</span><input name="etapas" defaultValue={etapas.join(', ')} className="campo" /></label>
          <button className="boton boton-linea">Guardar etapas</button>
        </form>
      </div>
    </div>
  );
}
