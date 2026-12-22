import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { conModulo } from '@/lib/api';
import { guardia } from '@/lib/guardia';
import { admin } from '@/lib/supabase';
import { diasEntre, esFecha, hoyBogota } from '@/lib/lotes';
import { avisadoHoy, horarioDeCobro, telefonoWa } from '@/lib/cobranza';
import { configCobranza, enviarRecordatorio, negocioCobranza, type FilaPago } from '@/lib/cobranza-servidor';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/cobranza`;
const volver = (id: string, aviso: string): never => { revalidatePath(ruta(id)); redirect(`${ruta(id)}?aviso=${encodeURIComponent(aviso)}`); };
const entero = (v: FormDataEntryValue | null, min: number, max: number, base: number) => { const n = Math.round(Number(v)); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : base; };

async function agregar(id: string, f: FormData) {
  'use server';
  const p = await conModulo(id, 'cobranza');
  if (!p) return;
  const nombre = String(f.get('nombre') ?? '').trim(), tel = telefonoWa(String(f.get('telefono') ?? '')), concepto = String(f.get('concepto') ?? '').trim().slice(0, 120);
  const valor = Number(String(f.get('valor') ?? '').replace(/\D/g, '')), vence = String(f.get('vence') ?? '');
  if (!tel) return volver(id, 'Revisa el celular: deben ser 10 dígitos, o el número completo con indicativo si es de otro país.');
  if (!concepto || !(valor > 0) || !esFecha(vence)) return volver(id, 'Faltan el concepto, el valor o la fecha.');
  if (f.get('autorizo') !== 'on') return volver(id, 'Confirma que el cliente aceptó recibir recordatorios por WhatsApp.');
  let { data: c } = await p.sb.from('contactos').select('id, nombre').eq('negocio_id', id).eq('canal', 'whatsapp').eq('wa_id', tel).maybeSingle();
  if (!c) ({ data: c } = await p.sb.from('contactos').insert({ negocio_id: id, canal: 'whatsapp', wa_id: tel, nombre: nombre || null, origen: 'cobranza' }).select('id, nombre').single());
  else if (!c.nombre && nombre) await p.sb.from('contactos').update({ nombre }).eq('id', c.id);
  if (!c) return volver(id, 'No se pudo guardar el cliente. Intenta de nuevo.');
  const { data: { user } } = await p.sb.auth.getUser();
  const { error } = await p.sb.from('pagos_pendientes').insert({ negocio_id: id, contacto_id: c.id, concepto, valor, vence, estado: 'pendiente', avisos_vencido: 0, autorizado_at: new Date().toISOString(), user_id: user?.id ?? null });
  volver(id, error ? 'No se pudo guardar. Intenta de nuevo.' : 'Pago pendiente guardado.');
}

async function cambiar(id: string, pagoId: string, estado: 'pagado' | 'anulado') {
  'use server';
  const p = await conModulo(id, 'cobranza');
  if (!p) return;
  await p.sb.from('pagos_pendientes').update({ estado, pagado_at: estado === 'pagado' ? new Date().toISOString() : null }).eq('id', pagoId).eq('negocio_id', id).eq('estado', 'pendiente');
  revalidatePath(ruta(id));
}

async function recordar(id: string, pagoId: string) {
  'use server';
  const p = await conModulo(id, 'cobranza');
  if (!p) return;
  const { data: fila } = await p.sb.from('pagos_pendientes').select('*').eq('id', pagoId).eq('negocio_id', id).eq('estado', 'pendiente').maybeSingle();
  if (!fila) return;
  if (!horarioDeCobro()) return volver(id, 'La ley solo permite cobrar de lunes a viernes de 7 a. m. a 7 p. m. y sábados de 8 a. m. a 3 p. m., sin festivos.');
  const { data: suyos } = await p.sb.from('pagos_pendientes').select('*').eq('negocio_id', id).eq('contacto_id', fila.contacto_id);
  if (((suyos ?? []) as FilaPago[]).some((x) => avisadoHoy(x, hoyBogota()))) return volver(id, 'A este cliente ya se le escribió hoy. Solo se permite un aviso al día.');
  const sb = admin(), n = await negocioCobranza(sb, id);
  let aviso = 'Recordatorio enviado.';
  if (!n) aviso = 'El servicio está pausado.';
  else try { aviso = (await enviarRecordatorio(sb, n, await configCobranza(sb, id), p.modulos.has('pagos'), fila as FilaPago)) ?? aviso; }
  catch (e) { console.error('[cobranza]', pagoId, e); aviso = 'WhatsApp no aceptó el mensaje. Revisa que la plantilla esté aprobada y tenga 5 variables.'; }
  volver(id, aviso);
}

async function guardar(id: string, f: FormData) {
  'use server';
  const p = await conModulo(id, 'cobranza');
  if (!p) return;
  const datos = { plantilla: String(f.get('plantilla') ?? '').trim() || null, como_pagar: String(f.get('como_pagar') ?? '').trim().slice(0, 300) || null,
    dias_antes: entero(f.get('dias_antes'), 0, 15, 3), cada_dias: entero(f.get('cada_dias'), 1, 30, 7), max_vencidos: entero(f.get('max_vencidos'), 0, 12, 4), updated_at: new Date().toISOString() };
  const { data: ya } = await p.sb.from('cobranza_config').select('negocio_id').eq('negocio_id', id).maybeSingle();
  const { error } = ya ? await p.sb.from('cobranza_config').update(datos).eq('negocio_id', id) : await p.sb.from('cobranza_config').insert({ negocio_id: id, ...datos });
  volver(id, error ? 'No se pudo guardar. Intenta de nuevo.' : 'Ajustes guardados.');
}

// Recordatorios de pago: quién debe, cuánto y cuándo vence, con avisos por WhatsApp
export default async function Cobranza({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aviso?: string }> }) {
  const [{ id }, { aviso }] = await Promise.all([params, searchParams]);
  const { sb, activo } = await guardia(id, 'cobranza');
  if (!activo) return <SinModulo negocioId={id} modulo="cobranza" />;
  const hoy = hoyBogota();
  const [{ data }, { data: hechos }, cfg] = await Promise.all([
    sb.from('pagos_pendientes').select('*, contacto:contactos(nombre, wa_id)').eq('negocio_id', id).eq('estado', 'pendiente').order('vence').limit(500),
    sb.from('pagos_pendientes').select('*, contacto:contactos(nombre, wa_id)').eq('negocio_id', id).eq('estado', 'pagado').order('pagado_at', { ascending: false }).limit(10),
    configCobranza(sb as Parameters<typeof configCobranza>[0], id),
  ]);
  type Fila = FilaPago & { pagado_at: string | null; contacto: { nombre: string | null; wa_id: string } | null };
  const pend = (data ?? []) as Fila[], pagados = (hechos ?? []) as Fila[];
  const suma = (l: Fila[]) => l.reduce((s, p) => s + Number(p.valor), 0);
  const vencidos = pend.filter((p) => p.vence < hoy);
  const quien = (p: Fila) => p.contacto?.nombre ?? `+${p.contacto?.wa_id ?? ''}`;
  const plazo = (p: Fila) => { const d = diasEntre(hoy, p.vence); return d === 0 ? 'Vence hoy' : d > 0 ? `Vence en ${d} ${d === 1 ? 'día' : 'días'}` : `Vencido hace ${-d} ${d === -1 ? 'día' : 'días'}`; };
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Recordatorios de pago</h1>
      {aviso && <p role="status" className="tarjeta border-primario p-3 text-sm">{aviso}</p>}
      {!cfg.plantilla && <p className="tarjeta p-3 text-sm">Los recordatorios automáticos empiezan cuando conectes WhatsApp y escribas abajo el nombre de la plantilla aprobada en Meta.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {[['Por cobrar', suma(pend), pend.length], ['Vencido', suma(vencidos), vencidos.length], ['Al día', suma(pend) - suma(vencidos), pend.length - vencidos.length]].map(([t, v, c]) => (
          <div key={t} className="tarjeta p-4"><p className="text-sm text-suave">{t}</p><p className="font-serif text-2xl">{pesos(Number(v))}</p><p className="text-xs text-suave">{c} {c === 1 ? 'pago' : 'pagos'}</p></div>))}
      </div>
      <section className="tarjeta overflow-x-auto p-5">
        <h2 className="text-xl">Pagos pendientes</h2>
        {!pend.length ? <p className="mt-2 text-sm text-suave">No hay pagos pendientes. Agrega el primero abajo.</p> : (
          <table className="mt-3 w-full min-w-[720px] text-sm">
            <thead className="text-left text-suave"><tr><th className="py-2">Cliente</th><th>Concepto</th><th>Valor</th><th>Vence</th><th>Avisos</th><th></th></tr></thead>
            <tbody>{pend.map((p) => (
              <tr key={p.id} className="border-t border-borde">
                <td className="py-2">{quien(p)}</td><td>{p.concepto}</td><td>{pesos(Number(p.valor))}</td>
                <td><span className={p.vence < hoy ? 'text-red-400' : ''}>{plazo(p)}</span><br /><span className="text-xs text-suave">{p.vence}</span></td>
                <td>{(p.aviso_previo_at ? 1 : 0) + p.avisos_vencido}</td>
                <td><div className="flex items-center justify-end gap-3 py-2">
                  <form action={recordar.bind(null, id, p.id)}><button className="boton boton-linea whitespace-nowrap text-xs">Recordar ahora</button></form>
                  <form action={cambiar.bind(null, id, p.id, 'pagado')}><button className="boton boton-linea whitespace-nowrap text-xs">Ya pagó</button></form>
                  <form action={cambiar.bind(null, id, p.id, 'anulado')}><button className="text-xs text-suave underline">Anular</button></form>
                </div></td>
              </tr>))}</tbody>
          </table>)}
      </section>
      <form action={agregar.bind(null, id)} className="tarjeta grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-xl sm:col-span-2">Agregar un pago pendiente</h2>
        <label><span className="etiqueta">Cliente</span><input name="nombre" required className="campo" placeholder="Nombre del cliente" /></label>
        <label><span className="etiqueta">Celular con WhatsApp</span><input name="telefono" type="tel" required className="campo" placeholder="310 555 0101" /></label>
        <label><span className="etiqueta">Concepto</span><input name="concepto" required maxLength={120} className="campo" placeholder="Saldo del pedido 120" /></label>
        <label><span className="etiqueta">Valor en pesos</span><input name="valor" required inputMode="numeric" className="campo" placeholder="250.000" /></label>
        <label><span className="etiqueta">Fecha de pago</span><input name="vence" type="date" required className="campo" /></label>
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input name="autorizo" type="checkbox" required className="mt-1" />El cliente aceptó que le enviemos recordatorios de pago por WhatsApp (Ley 1581).</label>
        <button className="boton boton-primario sm:col-span-2">Guardar pago pendiente</button>
      </form>
      <form action={guardar.bind(null, id)} className="tarjeta grid gap-3 p-5 sm:grid-cols-3">
        <h2 className="text-xl sm:col-span-3">Ajustes de los avisos</h2>
        <label><span className="etiqueta">Avisar antes de vencer (días)</span><input name="dias_antes" type="number" min={0} max={15} defaultValue={cfg.dias_antes} className="campo" /></label>
        <label><span className="etiqueta">Si se vence, repetir cada (días)</span><input name="cada_dias" type="number" min={1} max={30} defaultValue={cfg.cada_dias} className="campo" /></label>
        <label><span className="etiqueta">Máximo de avisos vencidos</span><input name="max_vencidos" type="number" min={0} max={12} defaultValue={cfg.max_vencidos} className="campo" /></label>
        <label className="sm:col-span-3"><span className="etiqueta">Cómo pagar, si no usas enlace de pago</span><input name="como_pagar" maxLength={300} defaultValue={cfg.como_pagar ?? ''} className="campo" placeholder="Nequi 310 555 0101 a nombre de…" /></label>
        <label className="sm:col-span-3"><span className="etiqueta">Plantilla aprobada en Meta (nombre exacto)</span><input name="plantilla" defaultValue={cfg.plantilla ?? ''} className="campo" placeholder="recordatorio_pago" /></label>
        <p className="text-sm text-suave sm:col-span-3">Texto sugerido para la plantilla: “Hola {'{{1}}'}, te recordamos tu pago de {'{{2}}'} por {'{{3}}'}, con fecha {'{{4}}'}. Puedes pagar por aquí: {'{{5}}'}. Si ya pagaste, no tengas en cuenta este mensaje.” Los avisos salen a las 8:30 a. m., máximo uno al día por cliente y nunca en domingo o festivo.</p>
        <button className="boton boton-primario sm:col-span-3">Guardar ajustes</button>
      </form>
      {!!pagados.length && <section className="tarjeta p-5"><h2 className="text-xl">Últimos pagos recibidos</h2>
        <ul className="mt-2 space-y-1 text-sm">{pagados.map((p) => <li key={p.id}>{quien(p)} · {p.concepto} · {pesos(Number(p.valor))} · {p.pagado_at ? hoyBogota(Date.parse(p.pagado_at)) : ''}</li>)}</ul></section>}
    </div>
  );
}
