import { MARCA } from '@/lib/marca';
import { usuario } from '@/lib/supabase';
import { guardarInstrucciones } from '../acciones';

export default async function Instrucciones() {
  const sb = await usuario();
  const { data } = await sb.from('instrucciones_base').select('version, contenido, activa, created_at').order('version', { ascending: false }).limit(10);
  const activa = data?.find((d) => d.activa);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
      <form action={guardarInstrucciones} className="space-y-3">
        <h1 className="text-3xl">{MARCA.textos.menuMetodologia}: instrucciones del agente</h1>
        <p className="text-sm text-suave">Metodología de Neuro Business Center (NBC). Al guardar, se crea una versión nueva y todos los agentes la usan desde el siguiente mensaje. Solo la ve el equipo de {MARCA.corto}.</p>
        <textarea name="contenido" rows={24} defaultValue={activa?.contenido ?? ''} className="campo font-mono text-sm" required />
        <button className="boton boton-primario">Guardar y actualizar todos los agentes</button>
      </form>
      <aside><h2 className="text-xl">Versiones</h2><ul className="mt-2 space-y-1 text-sm">{data?.map((d) => <li key={d.version}>v{d.version} · {new Date(d.created_at).toLocaleDateString('es-CO')} {d.activa && <span className="chip">activa</span>}</li>)}</ul></aside>
    </div>
  );
}
