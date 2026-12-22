import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia, sedesDe } from '@/lib/guardia';
import { admin } from '@/lib/supabase';
import { reservar, textoHora, type NegocioAgenda } from '@/lib/agenda';
import { celular } from '@/lib/qr';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/agenda`;
const BOGOTA = 5 * 3600e3;
const ahoraLocal = () => new Date(Date.now() - BOGOTA);
const diaLocal = (iso: string) => new Date(new Date(iso).getTime() - BOGOTA).toISOString().slice(0, 10);

async function guardarServicio(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'agenda');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || '').trim(), duracion_min: Math.max(10, Number(f.get('duracion')) || 60), precio: f.get('precio') ? Number(f.get('precio')) : null, primera_visita: f.get('primera_visita') === 'on', activo: f.get('activo') !== 'off' };
  if (!fila.nombre) return;
  if (id) await p.sb.from('servicios').update(fila).eq('id', id).eq('negocio_id', negocioId);
  else await p.sb.from('servicios').insert({ ...fila, negocio_id: negocioId });
  revalidatePath(ruta(negocioId));
}

async function nuevaCita(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'agenda');
  if (!p) return;
  const tel = celular(String(f.get('telefono') || ''));
  const nombre = String(f.get('nombre') || '').trim();
  if (!tel || !nombre) throw new Error('Escribe el nombre y un celular válido');
  const { data: n } = await admin().from('negocios').select('id, google_refresh_token, google_calendario, agenda').eq('id', negocioId).single();
  let { data: c } = await p.sb.from('contactos').select('id').eq('negocio_id', negocioId).eq('canal', 'whatsapp').eq('wa_id', tel).maybeSingle();
  if (!c) ({ data: c } = await p.sb.from('contactos').insert({ negocio_id: negocioId, canal: 'whatsapp', wa_id: tel, nombre, origen: 'panel', etapa: 'negociando' }).select('id').single());
  const servicioId = String(f.get('servicio_id') || '') || null;
  const { data: s } = servicioId ? await p.sb.from('servicios').select('nombre, duracion_min, primera_visita').eq('id', servicioId).maybeSingle() : { data: null };
  const inicio = new Date(`${f.get('fecha')}T${f.get('hora')}:00-05:00`);
  await reservar(admin(), n as NegocioAgenda, { contacto_id: c!.id, inicio, servicio: s?.nombre ?? null, servicio_id: servicioId, minutos: s?.duracion_min, sede_id: String(f.get('sede_id') || '') || null,
    primera_visita: f.get('primera_visita') === 'on' || !!s?.primera_visita, origen: 'panel', titulo: `${s?.nombre ?? 'Cita'} · ${nombre}`, detalle: `Agendada desde el panel. Celular: +${tel}` });
  await p.sb.from('contactos').update({ fecha_cita: inicio.toISOString() }).eq('id', c!.id);
  revalidatePath(ruta(negocioId));
}

async function estadoCita(negocioId: string, citaId: string, estado: string) {
  'use server';
  const p = await conModulo(negocioId, 'agenda');
  if (!p || !['asistio', 'no_asistio', 'cancelada'].includes(estado)) return;
  await p.sb.from('citas').update({ estado, ...(estado === 'asistio' ? { llegada_at: new Date().toISOString() } : {}) }).eq('id', citaId).eq('negocio_id', negocioId);
  revalidatePath(ruta(negocioId));
}

async function guardarRecordatorio(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'agenda');
  if (!p) return;
  await admin().from('negocios').update({ plantilla_recordatorio: String(f.get('plantilla') || '') || null }).eq('id', negocioId);
  revalidatePath(ruta(negocioId));
}

const ESTADO: Record<string, string> = { agendada: 'Agendada', asistio: 'Llegó', no_asistio: 'No llegó', cancelada: 'Cancelada' };

// Agenda y citas: la semana, servicios, agendamiento en línea, primeras visitas, llegada con QR y recordatorios
export default async function AgendaPanel({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ semana?: string }> }) {
  const { id } = await params;
  const { semana } = await searchParams;
  const { sb, activo } = await guardia(id, 'agenda');
  if (!activo) return <SinModulo negocioId={id} modulo="agenda" />;
  const base = /^\d{4}-\d{2}-\d{2}$/.test(semana ?? '') ? new Date(`${semana}T00:00:00-05:00`) : ahoraLocal();
  const lunes = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - ((base.getUTCDay() + 6) % 7), 5));
  const dias = Array.from({ length: 7 }, (_, i) => new Date(lunes.getTime() + i * 864e5).toISOString().slice(0, 10));
  const [sedes, { data: servicios }, { data: citas }, { data: n }] = await Promise.all([
    sedesDe(sb, id),
    sb.from('servicios').select('*').eq('negocio_id', id).order('nombre'),
    sb.from('citas').select('*, contacto:contactos(nombre, wa_id), sede:sedes(nombre)').eq('negocio_id', id).gte('inicio', lunes.toISOString()).lt('inicio', new Date(lunes.getTime() + 7 * 864e5).toISOString()).order('inicio'),
    sb.from('negocios').select('plantilla_recordatorio').eq('id', id).single(),
  ]);
  const lista = citas ?? [];
  const otra = (d: number) => new Date(lunes.getTime() + d * 864e5).toISOString().slice(0, 10);
  const sitio = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-3xl">Agenda y citas</h1>
          <p className="text-sm text-suave">La IA ofrece en el chat solo los horarios libres y deja la cita aquí. Enlace para agendar en línea: <Link href={`/agendar/${id}`} target="_blank" className="underline">{sitio || ''}/agendar/{id.slice(0, 8)}…</Link> · <Link href={`/panel/${id}/integraciones`} className="underline">Horario y Google Calendar</Link></p></div>
        <div className="flex gap-2 text-sm"><Link href={`?semana=${otra(-7)}`} className="boton boton-linea">← Anterior</Link><Link href="?" className="boton boton-linea">Hoy</Link><Link href={`?semana=${otra(7)}`} className="boton boton-linea">Siguiente →</Link></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="tarjeta p-5"><p className="etiqueta">Citas de la semana</p><p className="font-serif text-3xl">{lista.filter((c) => c.estado !== 'cancelada').length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Primeras visitas</p><p className="font-serif text-3xl">{lista.filter((c) => c.primera_visita && c.estado !== 'cancelada').length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Llegaron</p><p className="font-serif text-3xl">{lista.filter((c) => c.estado === 'asistio').length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">No llegaron</p><p className="font-serif text-3xl">{lista.filter((c) => c.estado === 'no_asistio').length}</p></div>
      </div>
      <div className="grid gap-3 md:grid-cols-7">
        {dias.map((d) => (
          <section key={d} className="tarjeta min-h-32 p-3">
            <h2 className="text-sm font-semibold">{new Date(`${d}T12:00:00-05:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/Bogota' })}</h2>
            <ul className="mt-2 space-y-2">{lista.filter((c) => diaLocal(c.inicio) === d).map((c) => (
              <li key={c.id} className={`rounded-lg border p-2 text-xs ${c.estado === 'cancelada' ? 'border-borde opacity-50' : c.primera_visita ? 'border-primario' : 'border-borde'}`}>
                <p className="font-medium">{new Date(c.inicio).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' })} · {c.contacto?.nombre ?? `+${c.contacto?.wa_id}`}</p>
                <p className="text-suave">{[c.servicio, c.sede?.nombre, c.primera_visita ? 'primera visita' : null, c.origen === 'en_linea' ? 'en línea' : null].filter(Boolean).join(' · ')}</p>
                <p className="mt-1"><span className="chip">{ESTADO[c.estado]}</span></p>
                {c.estado === 'agendada' && <div className="mt-1 flex gap-2">
                  <form action={estadoCita.bind(null, id, c.id, 'asistio')}><button className="underline">Llegó</button></form>
                  <form action={estadoCita.bind(null, id, c.id, 'no_asistio')}><button className="underline">No llegó</button></form>
                  <form action={estadoCita.bind(null, id, c.id, 'cancelada')}><button className="text-suave underline">Cancelar</button></form></div>}
              </li>))}</ul>
          </section>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={nuevaCita.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-xl sm:col-span-2">Cita nueva</h2>
          <label><span className="etiqueta">Nombre</span><input name="nombre" required className="campo" /></label>
          <label><span className="etiqueta">Celular</span><input name="telefono" required className="campo" placeholder="310 555 0101" /></label>
          <label><span className="etiqueta">Servicio</span><select name="servicio_id" className="campo"><option value="">—</option>{(servicios ?? []).filter((s) => s.activo).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
          <label><span className="etiqueta">Sede</span><select name="sede_id" className="campo">{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
          <label><span className="etiqueta">Fecha</span><input type="date" name="fecha" required className="campo" /></label>
          <label><span className="etiqueta">Hora</span><input type="time" name="hora" required className="campo" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="primera_visita" />Primera visita</label>
          <button className="boton boton-primario">Agendar</button>
        </form>
        <section className="tarjeta p-5">
          <h2 className="text-xl">Servicios que se agendan</h2>
          <p className="text-sm text-suave">La IA los ofrece con su duración y precio. Marca los de primera visita o valoración.</p>
          <ul className="mt-3 space-y-2">{(servicios ?? []).map((s) => (
            <li key={s.id}><form action={guardarServicio.bind(null, id)} className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="id" value={s.id} />
              <input name="nombre" defaultValue={s.nombre} className="campo w-40" /><input name="duracion" type="number" defaultValue={s.duracion_min} className="campo w-20" /><span className="text-xs text-suave">min</span>
              <input name="precio" type="number" defaultValue={s.precio ?? ''} placeholder="Precio" className="campo w-28" />
              <label className="flex gap-1 text-xs"><input type="checkbox" name="primera_visita" defaultChecked={s.primera_visita} />1.ª visita</label>
              <select name="activo" defaultValue={s.activo ? 'on' : 'off'} className="campo w-24 text-xs"><option value="on">Activo</option><option value="off">Inactivo</option></select>
              <button className="text-xs underline">Guardar</button>{s.precio ? <span className="text-xs text-suave">{pesos(Number(s.precio))}</span> : null}
            </form></li>))}</ul>
          <form action={guardarServicio.bind(null, id)} className="mt-3 flex flex-wrap gap-2 text-sm">
            <input name="nombre" required placeholder="Servicio nuevo" className="campo w-40" /><input name="duracion" type="number" defaultValue={60} className="campo w-20" /><input name="precio" type="number" placeholder="Precio" className="campo w-28" />
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="primera_visita" />1.ª visita</label><button className="boton boton-linea text-xs">Agregar</button>
          </form>
        </section>
      </div>
      <form action={guardarRecordatorio.bind(null, id)} className="tarjeta flex flex-wrap items-end gap-3 p-5">
        <label className="flex-1"><span className="etiqueta">Recordatorio por WhatsApp 24 horas antes (nombre exacto de la plantilla aprobada en Meta; variables: nombre, fecha y hora, enlace de llegada)</span><input name="plantilla" defaultValue={n?.plantilla_recordatorio ?? ''} placeholder="recordatorio_cita" className="campo" /></label>
        <button className="boton boton-linea">Guardar</button>
        <p className="w-full text-xs text-suave">Al confirmar la cita, el cliente recibe su enlace de llegada con código QR. En la recepción se abre ese enlace (o se escanea el QR) y queda marcada la llegada. Próxima cita de ejemplo: {lista[0] ? textoHora(new Date(lista[0].inicio)) : 'sin citas esta semana'}.</p>
      </form>
    </div>
  );
}
