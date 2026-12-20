import { usuario } from '@/lib/supabase';
import { guardarPlantilla } from '../acciones';
import { SECTORES } from '@/lib/formulario';

export default async function Plantillas() {
  const { data } = await (await usuario()).from('plantillas_sector').select('sector, nombre, guion, objeciones');
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Plantillas por sector</h1>
      <p className="text-sm text-suave">El agente de cada cliente arranca con el guion de su sector, no de cero.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        {SECTORES.map((s) => {
          const p = data?.find((d) => d.sector === s.id);
          return (
            <form key={s.id} action={guardarPlantilla} className="tarjeta space-y-2 p-5">
              <input type="hidden" name="sector" value={s.id} />
              <h2 className="text-2xl">{s.nombre}</h2>
              <input name="nombre" defaultValue={p?.nombre ?? s.nombre} className="campo" />
              <textarea name="guion" rows={6} defaultValue={p?.guion ?? ''} placeholder="Guion de venta del sector" className="campo text-sm" />
              <textarea name="objeciones" rows={4} defaultValue={((p?.objeciones ?? []) as { objecion: string; respuesta: string }[]).map((o) => `${o.objecion} → ${o.respuesta}`).join('\n')} placeholder="Objeción → respuesta (una por línea)" className="campo text-sm" />
              <button className="boton boton-primario text-sm">Guardar</button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
