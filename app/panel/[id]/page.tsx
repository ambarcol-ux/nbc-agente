import Link from 'next/link';
import { usuario } from '@/lib/supabase';
import { calcular } from '@/lib/indicadores';
import { modulosNegocio } from '@/lib/api';
import { MODULOS } from '@/lib/modulos';
import { INDICADORES, conMensajes, incluyePlan, PLANES, type Plan } from '@/lib/planes';
import { avance, type Datos } from '@/lib/formulario';
import Icono from '@/components/Icono';
import { Area, Dona, Horas } from '@/components/Graficas';

export default async function Tablero({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { id } = await params;
  const dias = Number((await searchParams).dias ?? 30);
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('plan, estado, agente_activo, wa_numero').eq('id', id).single();
  const plan = n!.plan as Plan;
  if (!conMensajes(plan)) return <InicioModulos id={id} plan={plan} />;
  const hasta = new Date(), desde = new Date(hasta.getTime() - dias * 864e5);
  const [ind, { data: form }, { count: sinResp }, { data: alertas }, { data: consumo }] = await Promise.all([
    calcular(sb, id, plan, desde, hasta),
    sb.from('formularios').select('datos, enviado_at').eq('negocio_id', id).maybeSingle(),
    sb.from('sin_respuesta').select('id', { count: 'exact', head: true }).eq('negocio_id', id).is('resuelta_at', null),
    sb.from('alertas').select('tipo, detalle, created_at').eq('negocio_id', id).order('created_at', { ascending: false }).limit(6),
    sb.from('consumo').select('tipo, cantidad').eq('negocio_id', id).eq('tipo', 'conversacion').gte('created_at', new Date(hasta.getFullYear(), hasta.getMonth(), 1).toISOString()),
  ]);
  const conversacionesMes = (consumo ?? []).reduce((s, x) => s + Number(x.cantidad), 0);
  const pasos = [
    { ok: !!form?.enviado_at, texto: `Formulario guiado (${avance((form?.datos ?? {}) as Datos, plan)} %)`, ruta: 'formulario' },
    { ok: !!n?.wa_numero, texto: n?.wa_numero ? `WhatsApp conectado: ${n.wa_numero}` : 'Conectar WhatsApp', ruta: 'whatsapp' },
    { ok: ['pruebas', 'activo'].includes(n!.estado), texto: 'Configuración y 20 preguntas de prueba', ruta: 'pruebas' },
    { ok: n!.agente_activo, texto: n!.agente_activo ? 'Agente activo' : 'Activación del agente', ruta: 'pruebas' },
  ];
  const modulos = await modulosNegocio(sb, id, plan);
  const bloqueados = INDICADORES.filter((i) => !incluyePlan(plan, i.desde) || (i.modulo && !modulos.has(i.modulo)));
  const hechos = pasos.filter((p) => p.ok).length;
  const conv = ind.conversaciones?.detalle as { porHora: number[]; porDia: { fecha: string; n: number }[]; nocturnas: number } | undefined;
  const temp = ind.temperatura?.detalle as { frio: number; tibio: number; caliente: number } | undefined;
  const usoPct = Math.min(100, Math.round((conversacionesMes / PLANES[plan].conversaciones) * 100));
  const tarjetas = Object.entries(ind).filter(([k]) => !['temperatura'].includes(k));
  return (
    <div className="space-y-6">
      {!n!.agente_activo && (
        <section className="tarjeta p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-xl">Implementación</h2><p className="text-sm text-suave"><b className="text-exito">{hechos} de {pasos.length}</b> pasos listos</p></div>
          <div className="mt-3 h-2 rounded-full bg-fondo"><div className="h-2 rounded-full bg-exito" style={{ width: `${(hechos / pasos.length) * 100}%` }} /></div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">{pasos.map((p) => <li key={p.texto}><Link href={`/panel/${id}/${p.ruta}`} className="flex items-center gap-3 rounded-xl border border-borde p-3 hover:bg-fondo"><span className={`grid h-7 w-7 place-items-center rounded-full ${p.ok ? 'bg-exito text-white' : 'bg-fondo text-suave'}`}>{p.ok ? <Icono n="check" className="h-4 w-4" /> : '·'}</span>{p.texto}</Link></li>)}</ul>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto"><h1 className="text-2xl">Tus resultados</h1><p className="text-sm text-suave">Últimos {dias} días</p></div>
        <div className="flex rounded-xl border border-borde bg-tarjeta p-1 text-sm">
          {[7, 15, 30, 90].map((d) => <Link key={d} href={`?dias=${d}`} className={`rounded-lg px-3 py-1.5 ${d === dias ? 'bg-primario text-white' : 'text-suave hover:text-texto'}`}>{d} días</Link>)}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tarjetas.map(([k, v]) => {
          const info = INDICADORES.find((i) => i.clave === k)!;
          const [icono, tono] = ICONOS[k] ?? ['grafica', 'bg-primario-suave text-primario-oscuro'];
          return (
            <div key={k} className="tarjeta p-5">
              <div className="flex items-start justify-between gap-3"><p className="text-sm text-suave">{v.nombre}</p><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tono}`}><Icono n={icono} className="h-[18px] w-[18px]" /></span></div>
              <p className="mt-2 font-serif text-3xl">{v.valor}</p><p className="mt-1 text-xs text-suave">{info.detalle}</p>
            </div>
          );
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="tarjeta p-5 lg:col-span-2">
          <div className="flex items-baseline justify-between"><h2 className="text-base">Conversaciones por día</h2><p className="font-serif text-2xl">{ind.conversaciones?.valor ?? 0}</p></div>
          <p className="text-xs text-suave">Clientes distintos que escribieron cada día</p>
          <div className="mt-3">{conv?.porDia?.length ? <Area datos={conv.porDia} /> : <p className="py-10 text-center text-sm text-suave">Aún no hay conversaciones en este periodo.</p>}</div>
        </section>
        <section className="tarjeta p-5">
          <h2 className="text-base">Clientes por temperatura</h2><p className="mb-4 text-xs text-suave">Según lo que preguntan</p>
          {temp ? <Dona centro={String(temp.frio + temp.tibio + temp.caliente)} subcentro="clientes" partes={[{ nombre: 'Calientes', valor: temp.caliente, color: 'var(--caliente)' }, { nombre: 'Tibios', valor: temp.tibio, color: 'var(--tibio)' }, { nombre: 'Fríos', valor: temp.frio, color: 'var(--frio)' }]} /> : <p className="text-sm text-suave">Sin datos.</p>}
        </section>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="tarjeta p-5 lg:col-span-2">
          <div className="flex items-baseline justify-between"><h2 className="text-base">Conversaciones por hora del día</h2>{conv && <p className="text-xs text-suave"><b className="text-texto">{conv.nocturnas}</b> de noche</p>}</div>
          <div className="mt-4">{conv ? <Horas datos={conv.porHora} /> : null}</div>
        </section>
        <div className="space-y-4">
          <section className="tarjeta p-5">
            <div className="flex items-baseline justify-between"><p className="text-sm text-suave">Conversaciones este mes</p><p className="text-xs text-suave">{usoPct} %</p></div>
            <p className="mt-1 font-serif text-2xl">{conversacionesMes.toLocaleString('es-CO')} <span className="text-base font-medium text-suave">de {PLANES[plan].conversaciones.toLocaleString('es-CO')}</span></p>
            <div className="mt-3 h-2 rounded-full bg-fondo"><div className={`h-2 rounded-full ${usoPct >= 90 ? 'bg-caliente' : usoPct >= 70 ? 'bg-tibio' : 'bg-primario'}`} style={{ width: `${usoPct}%` }} /></div>
          </section>
          <Link href={`/panel/${id}/conocimiento`} className="tarjeta block p-5 hover:border-primario">
            <p className="text-sm text-suave">Preguntas que el agente no supo</p><p className="mt-1 font-serif text-2xl">{sinResp ?? 0}</p><p className="text-xs font-medium text-primario-oscuro">Contéstalas y desde ahí las sabe →</p>
          </Link>
        </div>
      </div>
      <section className="tarjeta p-5">
        <h2 className="text-base">Últimas alertas</h2>
        <ul className="mt-3 divide-y divide-borde">
          {(alertas ?? []).map((a) => <li key={a.created_at} className="flex items-center gap-3 py-2.5 text-sm"><span className={`punto ${a.tipo.includes('caliente') ? 'bg-caliente' : a.tipo.includes('venta') ? 'bg-exito' : 'bg-tibio'}`} /><span className="mr-auto">{a.detalle}</span><span className="shrink-0 text-xs text-suave">{new Date(a.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></li>)}
          {!alertas?.length && <li className="py-2 text-sm text-suave">Sin alertas</li>}
        </ul>
      </section>
      {bloqueados.length > 0 && <p className="rounded-xl bg-primario-suave p-4 text-sm text-primario-oscuro">Con Crece o el módulo de pauta también verías: {bloqueados.map((b) => b.nombre).join(", ")}. <Link href={`/panel/${id}/modulos`} className="font-semibold underline">Ver módulos</Link></p>}
    </div>
  );
}

/** Inicio del plan "Solo módulos": acceso a cada módulo, sin indicadores de chats. */
async function InicioModulos({ id, plan }: { id: string; plan: Plan }) {
  const sb = await usuario();
  const modulos = [...await modulosNegocio(sb, id, plan)].filter((m) => MODULOS[m].ruta);
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl">Tus módulos</h1><p className="text-sm text-suave">Entra a cada uno para trabajar.</p></div>
      {!modulos.length && <p className="tarjeta p-5 text-sm text-suave">Aún no tienes módulos activos. Estamos preparando tu cuenta; si necesitas algo, escríbenos por <Link href={`/panel/${id}/soporte`} className="underline">soporte</Link>.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {modulos.map((m) => (
          <Link key={m} href={`/panel/${id}/${MODULOS[m].ruta}`} className="tarjeta flex items-start gap-3 p-5 hover:border-primario">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primario-suave text-primario-oscuro"><Icono n={MODULOS[m].icono} className="h-5 w-5" /></span>
            <span><span className="block font-medium">{MODULOS[m].nombre.replace(/ \(.*\)$/, '')}</span><span className="mt-1 block text-sm text-suave">{MODULOS[m].incluye}.</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

const ICONOS: Record<string, [string, string]> = {
  primera_respuesta: ['reloj', 'bg-sky-50 text-sky-600'],
  conversaciones: ['chats', 'bg-primario-suave text-primario-oscuro'],
  ventas: ['dinero', 'bg-emerald-50 text-emerald-600'],
  conversion: ['grafica', 'bg-violet-50 text-violet-600'],
  objeciones: ['ayuda', 'bg-amber-50 text-amber-600'],
  recuperados: ['campanas', 'bg-rose-50 text-rose-600'],
  recompra: ['equipo', 'bg-teal-50 text-teal-600'],
  costo_interesado: ['dinero', 'bg-sky-50 text-sky-600'],
  costo_venta: ['dinero', 'bg-amber-50 text-amber-600'],
  roas: ['grafica', 'bg-emerald-50 text-emerald-600'],
  mejor_anuncio: ['campanas', 'bg-primario-suave text-primario-oscuro'],
};
