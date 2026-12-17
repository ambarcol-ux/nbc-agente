import Link from 'next/link';
import { usuario } from '@/lib/supabase';
import { calcular } from '@/lib/indicadores';
import { INDICADORES, incluyePlan, PLANES, type Plan } from '@/lib/planes';
import { avance, type Datos } from '@/lib/formulario';

export default async function Tablero({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { id } = await params;
  const dias = Number((await searchParams).dias ?? 30);
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('plan, estado, agente_activo, wa_numero').eq('id', id).single();
  const plan = n!.plan as Plan;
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
  const bloqueados = INDICADORES.filter((i) => !incluyePlan(plan, i.desde));
  return (
    <div className="space-y-8">
      {!n!.agente_activo && (
        <section className="tarjeta p-6">
          <h2 className="text-2xl">Implementación</h2>
          <ul className="mt-3 space-y-2">{pasos.map((p) => <li key={p.texto}><Link href={`/panel/${id}/${p.ruta}`} className="flex gap-2"><span className={p.ok ? 'text-oro' : 'text-suave'}>{p.ok ? '✓' : '○'}</span>{p.texto}</Link></li>)}</ul>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-3xl">Tus resultados</h1>
        {[7, 15, 30, 90].map((d) => <Link key={d} href={`?dias=${d}`} className={`boton py-1 text-sm ${d === dias ? 'boton-oro' : 'boton-linea'}`}>{d} días</Link>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(ind).map(([k, v]) => {
          const info = INDICADORES.find((i) => i.clave === k)!;
          return <div key={k} className="tarjeta p-5"><p className="text-sm text-suave">{v.nombre}</p><p className="mt-1 font-serif text-4xl">{v.valor}</p><p className="mt-1 text-xs text-suave">{info.detalle}</p></div>;
        })}
      </div>
      {ind.conversaciones?.detalle ? <Horas datos={(ind.conversaciones.detalle as { porHora: number[] }).porHora} /> : null}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="tarjeta p-5"><p className="text-sm text-suave">Conversaciones este mes</p><p className="font-serif text-3xl">{conversacionesMes} / {PLANES[plan].conversaciones}</p></div>
        <Link href={`/panel/${id}/conocimiento`} className="tarjeta p-5"><p className="text-sm text-suave">Preguntas que el agente no supo</p><p className="font-serif text-3xl">{sinResp ?? 0}</p><p className="text-xs text-oro-claro">Contéstalas y desde ahí las sabe →</p></Link>
        <div className="tarjeta p-5"><p className="text-sm text-suave">Últimas alertas</p>{(alertas ?? []).map((a) => <p key={a.created_at} className="mt-1 text-xs">{a.detalle}</p>)}{!alertas?.length && <p className="text-xs text-suave">Sin alertas</p>}</div>
      </div>
      {bloqueados.length > 0 && <p className="text-sm text-suave">Con un plan superior también verías: {bloqueados.map((b) => b.nombre).join(', ')}.</p>}
    </div>
  );
}

function Horas({ datos }: { datos: number[] }) {
  const max = Math.max(1, ...datos);
  return (
    <div className="tarjeta p-5">
      <p className="text-sm text-suave">Conversaciones por hora del día</p>
      <div className="mt-3 flex h-28 items-end gap-1">
        {datos.map((v, h) => <div key={h} title={`${h}:00 · ${v}`} className="flex-1 rounded-t bg-oro" style={{ height: `${(v / max) * 100}%`, opacity: h >= 19 || h < 7 ? 0.55 : 1 }} />)}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-suave"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
    </div>
  );
}
