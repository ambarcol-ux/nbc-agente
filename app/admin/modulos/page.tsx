import Link from 'next/link';
import { usuario } from '@/lib/supabase';
import { LISTA_MODULOS, MODULOS, incluidoEnPlan, mensualidad, sirveEnPlan } from '@/lib/modulos';
import { PLANES, pesos, type Plan } from '@/lib/planes';
import { guardarModulos } from '../acciones';

// Módulos por cliente: lo que pidió, lo que tiene activo y su mensualidad total
export default async function ModulosAdmin() {
  const sb = await usuario();
  const [{ data: negocios }, { data: filas }, { data: pedidos }, { data: sedes }] = await Promise.all([
    sb.from('negocios').select('id, nombre, plan').order('nombre'),
    sb.from('negocio_modulos').select('negocio_id, modulo, activo, precio_mensual, precio_implementacion'),
    sb.from('solicitudes_modulo').select('negocio_id, modulo, created_at').eq('estado', 'pendiente').order('created_at'),
    sb.from('sedes').select('negocio_id').eq('activa', true),
  ]);
  const de = (id: string) => (filas ?? []).filter((f) => f.negocio_id === id);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Módulos por cliente</h1>
      {!!pedidos?.length && (
        <section className="tarjeta p-5">
          <h2 className="text-xl">Pedidos desde el panel</h2>
          <ul className="mt-2 space-y-1 text-sm">{pedidos.map((p, i) => <li key={i}><b>{negocios?.find((n) => n.id === p.negocio_id)?.nombre}</b> pidió {MODULOS[p.modulo as keyof typeof MODULOS]?.nombre ?? p.modulo} · {new Date(p.created_at).toLocaleDateString('es-CO')}</li>)}</ul>
          <p className="mt-2 text-xs text-suave">Al activarlo abajo se genera la factura de implementación del módulo en el próximo ciclo de cobro, y se suma a la mensualidad.</p>
        </section>
      )}
      {(negocios ?? []).map((n) => {
        const plan = n.plan as Plan;
        const mods = de(n.id);
        const men = mensualidad(plan, mods, (sedes ?? []).filter((s) => s.negocio_id === n.id).length || 1);
        const pedido = new Set((pedidos ?? []).filter((p) => p.negocio_id === n.id).map((p) => p.modulo));
        return (
          <form key={n.id} action={guardarModulos} className="tarjeta p-5">
            <input type="hidden" name="negocio_id" value={n.id} />
            <div className="flex flex-wrap items-baseline gap-3">
              <Link href={`/panel/${n.id}/modulos`} className="text-xl">{n.nombre}</Link><span className="chip">{PLANES[plan].nombre}</span>
              <span className="ml-auto text-sm">Mensualidad: <b>{pesos(men.total)}</b> + IVA</span>
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {LISTA_MODULOS.filter((m) => sirveEnPlan(plan, m)).map((m) => {
                const f = mods.find((x) => x.modulo === m), enPlan = incluidoEnPlan(plan, m);
                return (
                  <label key={m} className={`flex items-center gap-2 rounded-lg border p-2 ${pedido.has(m) ? 'border-primario' : 'border-borde'}`}>
                    <input type="checkbox" name="modulos" value={m} defaultChecked={enPlan || !!f?.activo} disabled={enPlan} />
                    <span className="flex-1">{MODULOS[m].nombre}{enPlan && <span className="text-xs text-suave"> · en el plan</span>}{pedido.has(m) && <span className="text-xs text-primario-oscuro"> · pedido</span>}</span>
                    {MODULOS[m].mensual == null && !enPlan && <>
                      <input name={`precio_${m}`} type="number" min={0} step={1000} defaultValue={f?.precio_mensual ?? ''} placeholder="$/mes" className="campo w-24 py-1 text-xs" />
                      <input name={`impl_${m}`} type="number" min={0} step={1000} defaultValue={f?.precio_implementacion ?? ''} placeholder="Impl." className="campo w-24 py-1 text-xs" />
                    </>}
                  </label>
                );
              })}
            </div>
            <button className="boton boton-primario mt-3 text-sm">Guardar módulos</button>
          </form>
        );
      })}
    </div>
  );
}
