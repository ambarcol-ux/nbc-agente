import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { permiso, modulosNegocio } from '@/lib/api';
import { usuario } from '@/lib/supabase';
import { LISTA_MODULOS, MODULOS, SEDE_ADICIONAL, incluidoEnPlan, esModulo, sirveEnPlan, type Modulo } from '@/lib/modulos';
import { PLANES, conIva, pesos, type Plan } from '@/lib/planes';
import Icono from '@/components/Icono';

async function pedir(negocioId: string, modulo: string) {
  'use server';
  const p = await permiso(negocioId);
  if (!p || !esModulo(modulo)) return;
  const { data: ya } = await p.sb.from('solicitudes_modulo').select('id').eq('negocio_id', negocioId).eq('modulo', modulo).eq('estado', 'pendiente').maybeSingle();
  if (!ya) {
    await p.sb.from('solicitudes_modulo').insert({ negocio_id: negocioId, modulo });
    await p.sb.from('alertas').insert({ negocio_id: negocioId, tipo: 'modulo', detalle: `${p.negocio.nombre} pidió el módulo ${MODULOS[modulo].nombre}.` });
  }
  revalidatePath(`/panel/${negocioId}/modulos`);
}

const GRUPOS = ['Ventas', 'Operación', 'Administración', 'Crecimiento'] as const;

// Catálogo de módulos: los activos y los que se pueden pedir. Los activa el equipo de NBC.
export default async function Modulos({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('plan').eq('id', id).single();
  if (!n) return null;
  const plan = n.plan as Plan;
  const [activos, { data: pedidos }] = await Promise.all([
    modulosNegocio(sb, id, plan),
    sb.from('solicitudes_modulo').select('modulo').eq('negocio_id', id).eq('estado', 'pendiente'),
  ]);
  const pendientes = new Set((pedidos ?? []).map((x) => x.modulo));
  const precio = (m: Modulo) => MODULOS[m].mensual == null ? 'Se cotiza' : `${pesos(conIva(MODULOS[m].mensual!))}/mes con IVA`;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Módulos</h1>
        <p className="mt-2 max-w-3xl text-sm text-suave">{PLANES[plan].mensajes ? `Tu plan ${PLANES[plan].nombre} es la base: la IA atiende y el CRM guarda a cada cliente. Agrega solo los módulos que necesitas; cada uno trabaja con los mismos clientes, sedes y equipo, y la IA usa su información para responder.` : 'Pagas solo los módulos que tengas activos. Todos trabajan con las mismas sedes y el mismo equipo.'} Precios antes de IVA: {pesos(50000)} o {pesos(75000)} al mes, más una implementación corta. Sede adicional: {pesos(SEDE_ADICIONAL)}/mes.</p>
      </div>
      {GRUPOS.map((g) => (
        <section key={g}>
          <h2 className="mb-3 text-xl">{g}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {LISTA_MODULOS.filter((m) => MODULOS[m].grupo === g && sirveEnPlan(plan, m) && (!MODULOS[m].aMedida || activos.has(m))).map((m) => {
              const info = MODULOS[m], activo = activos.has(m), enPlan = incluidoEnPlan(plan, m);
              return (
                <article key={m} className="tarjeta flex flex-col p-5">
                  <div className="flex items-start gap-3">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${activo ? 'bg-primario text-white' : 'bg-primario-suave text-primario-oscuro'}`}><Icono n={info.icono} className="h-5 w-5" /></span>
                    <div><h3 className="text-lg leading-tight">{info.nombre}</h3><p className="text-xs text-suave">{enPlan ? `Incluido en ${PLANES[plan].nombre}` : precio(m)}{!enPlan && info.implementacion ? ` · implementación ${pesos(info.implementacion)} + IVA` : ''}</p></div>
                  </div>
                  <p className="mt-3 flex-1 text-sm text-suave">{info.incluye}.</p>
                  <div className="mt-4">
                    {activo ? (info.ruta ? <Link href={`/panel/${id}/${info.ruta}`} className="boton boton-linea text-sm">Abrir</Link> : <span className="chip">Activo</span>)
                      : pendientes.has(m) ? <span className="chip">Pedido: te contactamos para activarlo</span>
                      : <form action={pedir.bind(null, id, m)}><button className="boton boton-primario text-sm">Lo quiero</button></form>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {plan === 'responde' && <p className="tarjeta p-5 text-sm">¿Necesitas inventario y agenda? El plan <b>Crece</b> ({pesos(conIva(PLANES.crece.mensualidad))}/mes con IVA) ya los trae. Escríbenos por <Link href={`/panel/${id}/soporte`} className="underline">soporte</Link>.</p>}
    </div>
  );
}
