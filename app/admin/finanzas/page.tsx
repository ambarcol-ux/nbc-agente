import { revalidatePath } from 'next/cache';
import { sesion, usuario } from '@/lib/supabase';
import { pesos, PLANES, type Plan } from '@/lib/planes';
import { repartoImplementacion, repartoMensualidad, repartoExtras, repartoModulo, repartoImplementacionModulo, comisionReferido, type Reparto } from '@/lib/finanzas';

async function guardarReferido(f: FormData) {
  'use server';
  const s = await sesion();
  if (!s?.esAdmin || !s.agenciaId) return;
  const num = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
  const id = String(f.get('id') || '');
  const fila = { agencia_id: s.agenciaId, empresa: String(f.get('empresa')), contacto: String(f.get('contacto') || '') || null, estado: String(f.get('estado') || 'referido'),
    implementacion: num('implementacion'), mensualidad: num('mensualidad'), notas: String(f.get('notas') || '') || null };
  const sb = await usuario();
  if (id) await sb.from('referidos').update(fila).eq('id', id); else await sb.from('referidos').insert(fila);
  revalidatePath('/admin/finanzas');
}

/** Mes actual en Bogotá (fuera del componente: la regla de pureza no permite Date.now() en el render). */
const mesActual = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 7);

type Linea = { clave: string; valor: number };
/** La mensualidad trae el detalle: el plan se reparte con su regla y cada módulo o sede con la suya. */
function repartoMensual(plan: Plan, valor: number, detalle: Linea[] | null, pct: number): Reparto {
  if (!detalle?.length) return repartoMensualidad(plan, valor, pct);
  return detalle.map((l) => (l.clave === 'plan' ? repartoMensualidad(plan, Number(l.valor), pct) : repartoModulo(l.clave, Number(l.valor), pct))).reduce(sumar, { tecnologia: 0, nbc: 0, fondoPauta: 0 });
}

const sumar = (a: Reparto, b: Reparto): Reparto => ({ tecnologia: a.tecnologia + b.tecnologia, nbc: a.nbc + b.nbc, fondoPauta: a.fondoPauta + b.fondoPauta });

// Finanzas de la alianza: lo cobrado en el mes y cómo se reparte
export default async function Finanzas({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes: m } = await searchParams;
  const mes = /^\d{4}-\d{2}$/.test(m ?? '') ? m! : mesActual();
  const [a, mm] = mes.split('-').map(Number);
  const desde = new Date(Date.UTC(a, mm - 1, 1, 5)).toISOString(), hasta = new Date(Date.UTC(a, mm, 1, 5)).toISOString();
  const sb = await usuario();
  const s = await sesion();
  const { data: ag } = await sb.from('agencias').select('fondo_pauta_pct').eq('id', s?.agenciaId ?? '').maybeSingle();
  const pct = Number(ag?.fondo_pauta_pct ?? 10);
  const { data: pagadas } = await sb.from('facturas_nbc').select('concepto, valor, detalle, negocio:negocios(nombre, plan)').eq('estado', 'pagada').gte('pagada_at', desde).lt('pagada_at', hasta);
  const { data: cartera } = await sb.from('facturas_nbc').select('valor, iva, vence, estado, negocio:negocios(nombre)').in('estado', ['pendiente', 'vencida']).order('vence');
  const { data: referidos } = await sb.from('referidos').select('*').order('created_at', { ascending: false });

  const filas = (pagadas ?? []).map((f) => {
    const n = f.negocio as unknown as { nombre: string; plan: Plan };
    const v = Number(f.valor);
    const r = f.concepto === 'implementacion' ? repartoImplementacion(n.plan, v)
      : f.concepto === 'modulo' ? repartoImplementacionModulo(v)
      : f.concepto === 'mensualidad' ? repartoMensual(n.plan, v, f.detalle as Linea[] | null, pct) : repartoExtras(v);
    return { nombre: n.nombre, plan: n.plan, concepto: f.concepto as string, valor: v, r };
  });
  const total = filas.reduce((t, f) => sumar(t, f.r), { tecnologia: 0, nbc: 0, fondoPauta: 0 });
  const cobrado = filas.reduce((t, f) => t + f.valor, 0);
  const comisiones = (referidos ?? []).filter((r) => r.estado === 'cerrado').map(comisionReferido);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end gap-4">
        <h1 className="text-3xl">Finanzas de la alianza</h1>
        <form className="ml-auto flex gap-2"><input type="month" name="mes" defaultValue={mes} className="campo" /><button className="boton boton-linea">Ver</button></form>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        {[['Cobrado (antes de IVA)', cobrado], ['Aliado tecnológico', total.tecnologia], ['Neuro Business Center', total.nbc], [`Fondo de pauta (${pct} %)`, total.fondoPauta]].map(([t, v]) => (
          <div key={t as string} className="tarjeta p-5"><p className="etiqueta">{t}</p><p className="text-2xl">{pesos(v as number)}</p></div>
        ))}
      </div>
      <p className="text-xs text-suave">Reglas: implementación del plan y de cada módulo 60 % aliado tecnológico y 40 % NBC. Mensualidad: primero el costo técnico y de soporte (Responde $75.000, Crece $111.000, y el costo estimado de cada módulo o sede); del resto sale el fondo de pauta y lo demás se reparte 50/50. Conversaciones extra 50/50. Pendiente: confirmar con NBC el reparto de los módulos.</p>

      <section className="tarjeta p-5">
        <h2 className="mb-3 text-xl">Pagos del mes</h2>
        <table className="w-full text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Cliente</th><th>Plan</th><th>Concepto</th><th>Valor</th><th>Tecnología</th><th>NBC</th><th>Fondo</th></tr></thead>
          <tbody>{filas.map((f, i) => <tr key={i} className="border-t border-borde"><td className="py-2">{f.nombre}</td><td>{PLANES[f.plan].nombre}</td><td>{f.concepto}</td><td>{pesos(f.valor)}</td><td>{pesos(f.r.tecnologia)}</td><td>{pesos(f.r.nbc)}</td><td>{pesos(f.r.fondoPauta)}</td></tr>)}</tbody></table>
        {!filas.length && <p className="text-sm text-suave">Sin pagos confirmados este mes.</p>}
      </section>

      <section className="tarjeta p-5">
        <h2 className="mb-3 text-xl">Cartera pendiente</h2>
        <ul className="space-y-1 text-sm">{(cartera ?? []).map((f, i) => <li key={i}>{(f.negocio as unknown as { nombre: string }).nombre}: {pesos(Number(f.valor) + Number(f.iva))} · vence {f.vence} · <span className="chip">{f.estado}</span></li>)}</ul>
        {!cartera?.length && <p className="text-sm text-suave">Nadie debe nada.</p>}
      </section>

      <section className="tarjeta p-5">
        <h2 className="text-xl">Clientes grandes referidos al ERP</h2>
        <p className="mb-3 text-xs text-suave">Comisión sugerida para NBC: 20 % de la implementación y 15 % de la mensualidad. Cerrados: {pesos(comisiones.reduce((s, c) => s + c.unaVez, 0))} una vez + {pesos(comisiones.reduce((s, c) => s + c.mensual, 0))} al mes.</p>
        <table className="mb-4 w-full text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Empresa</th><th>Estado</th><th>Implementación</th><th>Mensualidad</th><th>Comisión</th></tr></thead>
          <tbody>{(referidos ?? []).map((r) => { const c = comisionReferido(r); return (
            <tr key={r.id} className="border-t border-borde"><td className="py-2">{r.empresa}{r.contacto ? ` · ${r.contacto}` : ''}</td><td>
              <form action={guardarReferido} className="flex gap-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="empresa" value={r.empresa} /><input type="hidden" name="contacto" value={r.contacto ?? ''} />
                <input type="hidden" name="implementacion" value={r.implementacion ?? ''} /><input type="hidden" name="mensualidad" value={r.mensualidad ?? ''} /><input type="hidden" name="notas" value={r.notas ?? ''} />
                <select name="estado" defaultValue={r.estado} className="campo py-1 text-xs">{['referido', 'en_negociacion', 'cerrado', 'perdido'].map((e) => <option key={e}>{e}</option>)}</select><button className="text-xs underline">Guardar</button></form></td>
              <td>{r.implementacion ? pesos(r.implementacion) : '—'}</td><td>{r.mensualidad ? pesos(r.mensualidad) : '—'}</td><td>{pesos(c.unaVez)} + {pesos(c.mensual)}/mes</td></tr>); })}</tbody></table>
        <form action={guardarReferido} className="grid gap-2 sm:grid-cols-5">
          <input name="empresa" required placeholder="Empresa" className="campo" /><input name="contacto" placeholder="Contacto" className="campo" />
          <input name="implementacion" type="number" placeholder="Implementación" className="campo" /><input name="mensualidad" type="number" placeholder="Mensualidad" className="campo" />
          <button className="boton boton-primario">Agregar referido</button>
        </form>
      </section>
    </div>
  );
}
