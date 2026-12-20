import { revalidatePath } from 'next/cache';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { semaforo, COLOR_SEMAFORO } from '@/lib/gerencial';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';
import Refrescar from '@/components/Refrescar';

const ETAPAS = [['nuevo', 'Nuevos'], ['conversando', 'Conversando'], ['interesado', 'Interesados'], ['negociando', 'Negociando'], ['ganado', 'Ganados'], ['perdido', 'Perdidos']] as const;
const ahoraBogota = () => new Date(Date.now() - 5 * 3600e3);

async function guardarMetas(negocioId: string, mes: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'gerencial');
  if (!p) return;
  for (const sedeId of f.getAll('sede_id').map(String)) {
    const ventas = Number(f.get(`ventas_${sedeId}`)) || 0, clientes = Number(f.get(`clientes_${sedeId}`)) || 0;
    const { data: ya } = await p.sb.from('metas').select('id').eq('negocio_id', negocioId).eq('sede_id', sedeId).eq('mes', `${mes}-01`).maybeSingle();
    if (ya) await p.sb.from('metas').update({ ventas, clientes }).eq('id', ya.id);
    else await p.sb.from('metas').insert({ negocio_id: negocioId, sede_id: sedeId, mes: `${mes}-01`, ventas, clientes });
  }
  revalidatePath(`/panel/${negocioId}/gerencial`);
}

// Tablero en tiempo real: ventas del mes, embudo por sede, metas y semáforo por sede
export default async function Gerencial({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, activo, modulos } = await guardia(id, 'gerencial');
  if (!activo) return <SinModulo negocioId={id} modulo="gerencial" />;
  const h = ahoraBogota();
  const mes = h.toISOString().slice(0, 7), dia = h.getUTCDate(), diasMes = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() + 1, 0)).getUTCDate();
  const inicio = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth(), 1, 5)).toISOString();
  const [sedes, { data: ventas }, { data: contactos }, { data: metas }, { data: caja }, { data: citas }] = await Promise.all([
    sedesDe(sb, id),
    sb.from('ventas').select('valor, sede_id, contacto_id, created_at').eq('negocio_id', id).gte('created_at', inicio),
    sb.from('contactos').select('id, etapa, sede_id, created_at').eq('negocio_id', id).gte('ultimo_mensaje_at', inicio),
    sb.from('metas').select('*').eq('negocio_id', id).eq('mes', `${mes}-01`),
    modulos.has('caja') ? sb.from('movimientos_caja').select('tipo, valor, sede_id').eq('negocio_id', id).gte('fecha', `${mes}-01`) : Promise.resolve({ data: [] as { tipo: string; valor: number; sede_id: string | null }[] }),
    modulos.has('agenda') ? sb.from('citas').select('estado, sede_id').eq('negocio_id', id).gte('inicio', inicio) : Promise.resolve({ data: [] as { estado: string; sede_id: string | null }[] }),
  ]);
  const principal = sedes.find((s) => s.principal)?.id ?? sedes[0]?.id;
  const deSede = (sid: string | null) => sid ?? principal; // lo que no tiene sede cuenta en la principal
  const porSede = sedes.map((s) => {
    const v = (ventas ?? []).filter((x) => deSede(x.sede_id) === s.id);
    const vendido = v.reduce((t, x) => t + Number(x.valor), 0);
    const m = (metas ?? []).find((x) => x.sede_id === s.id);
    const c = (contactos ?? []).filter((x) => deSede(x.sede_id) === s.id);
    const ingresos = (caja ?? []).filter((x) => x.tipo === 'ingreso' && deSede(x.sede_id) === s.id).reduce((t, x) => t + Number(x.valor), 0);
    const gastos = (caja ?? []).filter((x) => x.tipo === 'gasto' && deSede(x.sede_id) === s.id).reduce((t, x) => t + Number(x.valor), 0);
    const ct = (citas ?? []).filter((x) => deSede(x.sede_id) === s.id);
    return { sede: s, vendido, ventas: v.length, meta: Number(m?.ventas ?? 0), metaClientes: Number(m?.clientes ?? 0), sem: semaforo(vendido, Number(m?.ventas ?? 0), dia, diasMes), embudo: ETAPAS.map(([k]) => c.filter((x) => x.etapa === k).length), conversion: c.length ? Math.round((c.filter((x) => x.etapa === 'ganado').length / c.length) * 100) : 0, ingresos, gastos, citas: ct.length, llegaron: ct.filter((x) => x.estado === 'asistio').length };
  });
  const total = porSede.reduce((t, s) => t + s.vendido, 0), metaTotal = porSede.reduce((t, s) => t + s.meta, 0);
  const semTotal = semaforo(total, metaTotal, dia, diasMes);
  return (
    <div className="space-y-6">
      <Refrescar segundos={60} />
      <div><h1 className="text-3xl">Tablero gerencial</h1><p className="text-sm text-suave">{mes} · día {dia} de {diasMes} · se actualiza solo cada minuto</p></div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="tarjeta p-5"><p className="etiqueta">Vendido en el mes</p><p className="font-serif text-3xl">{pesos(total)}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Meta del mes</p><p className="font-serif text-3xl">{metaTotal ? pesos(metaTotal) : '—'}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Avance</p><p className="font-serif text-3xl">{semTotal.avance} %</p><p className="text-xs text-suave">A esta altura debería ir en {pesos(semTotal.esperado)}</p></div>
        <div className="tarjeta flex items-center gap-3 p-5"><span className={`h-10 w-10 rounded-full ${COLOR_SEMAFORO[semTotal.estado]}`} /><div><p className="etiqueta">Semáforo general</p><p className="text-lg">{semTotal.estado === 'sin_meta' ? 'Sin meta' : semTotal.estado}</p></div></div>
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="mb-3 text-xl">Por sede</h2>
        <table className="w-full min-w-[900px] text-sm">
          <thead className="text-left text-suave"><tr><th className="py-2">Sede</th><th /><th>Vendido</th><th>Meta</th><th>Avance</th>{ETAPAS.map(([, t]) => <th key={t}>{t}</th>)}<th>Conversión</th>{modulos.has('caja') && <th>Utilidad caja</th>}{modulos.has('agenda') && <th>Citas</th>}</tr></thead>
          <tbody>{porSede.map((s) => (
            <tr key={s.sede.id} className="border-t border-borde"><td className="py-3 font-medium">{s.sede.nombre}</td><td><span className={`inline-block h-4 w-4 rounded-full ${COLOR_SEMAFORO[s.sem.estado]}`} title={s.sem.estado} /></td>
              <td>{pesos(s.vendido)}<p className="text-xs text-suave">{s.ventas} ventas</p></td><td>{s.meta ? pesos(s.meta) : '—'}</td>
              <td><div className="h-2 w-24 rounded bg-fondo"><div className={`h-2 rounded ${COLOR_SEMAFORO[s.sem.estado]}`} style={{ width: `${Math.min(100, s.sem.avance)}%` }} /></div><p className="text-xs">{s.sem.avance} %</p></td>
              {s.embudo.map((n, i) => <td key={i}>{n}</td>)}<td>{s.conversion} %</td>
              {modulos.has('caja') && <td className={s.ingresos - s.gastos < 0 ? 'text-red-500' : ''}>{pesos(s.ingresos - s.gastos)}</td>}
              {modulos.has('agenda') && <td>{s.llegaron}/{s.citas}</td>}</tr>))}</tbody>
        </table>
        <p className="mt-2 text-xs text-suave">Verde: va al ritmo de la meta o mejor. Amarillo: entre el 80 % y el 100 % del ritmo. Rojo: por debajo del 80 %.</p>
      </section>
      <form action={guardarMetas.bind(null, id, mes)} className="tarjeta p-5">
        <h2 className="text-xl">Metas de {mes}</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">{sedes.map((s) => { const m = porSede.find((x) => x.sede.id === s.id)!; return (
          <fieldset key={s.id} className="rounded-xl border border-borde p-3"><legend className="px-1 text-sm font-medium">{s.nombre}</legend><input type="hidden" name="sede_id" value={s.id} />
            <label><span className="etiqueta">Ventas ($)</span><input name={`ventas_${s.id}`} type="number" min={0} defaultValue={m.meta || ''} className="campo" /></label>
            <label><span className="etiqueta">Clientes nuevos</span><input name={`clientes_${s.id}`} type="number" min={0} defaultValue={m.metaClientes || ''} className="campo" /></label></fieldset>); })}</div>
        <button className="boton boton-primario mt-3">Guardar metas</button>
      </form>
    </div>
  );
}
