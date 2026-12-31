import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { AVISO_LIMITE, puedeUsar } from '@/lib/limites';
import { admin } from '@/lib/supabase';
import { modulosNegocio } from '@/lib/api';
import { libres, reservar, textoHora, type NegocioAgenda } from '@/lib/agenda';
import { celular } from '@/lib/qr';
import { AVISO_VERSION } from '@/lib/procesar';
import { pesos } from '@/lib/planes';

async function negocioConAgenda(id: string) {
  const sb = admin();
  const { data: n } = await sb.from('negocios').select('id, nombre, plan, razon_social, google_refresh_token, google_calendario, agenda').eq('id', id).maybeSingle();
  if (!n || !(await modulosNegocio(sb, id, n.plan)).has('agenda')) return null;
  return { sb, n };
}

async function agendar(negocioId: string, f: FormData) {
  'use server';
  const r = await negocioConAgenda(negocioId);
  if (!r) return;
  const { sb, n } = r;
  if (!(await puedeUsar(await headers(), null, 'agendar'))) redirect(`/agendar/${negocioId}?error=espera`);
  const tel = celular(String(f.get('telefono') || '')), nombre = String(f.get('nombre') || '').trim().slice(0, 80);
  // La sede y el servicio deben ser de este negocio
  const sedeId = String(f.get('sede_id') || '') || null, servicioId = String(f.get('servicio_id') || '') || null;
  if (sedeId) { const { data: sd } = await sb.from('sedes').select('id').eq('id', sedeId).eq('negocio_id', negocioId).eq('activa', true).maybeSingle(); if (!sd) redirect(`/agendar/${negocioId}?error=datos`); }
  const inicio = new Date(String(f.get('inicio')));
  if (!tel || !nombre || isNaN(inicio.getTime()) || f.get('autoriza') !== 'on') redirect(`/agendar/${negocioId}?error=datos`);
  const libre = await libres(sb, n as NegocioAgenda, new Date(inicio.getTime() - 60e3), 1, sedeId);
  if (!libre.length || Math.abs(libre[0].getTime() - inicio.getTime()) > 60e3) redirect(`/agendar/${negocioId}?error=ocupado`);
  let { data: c } = await sb.from('contactos').select('id').eq('negocio_id', negocioId).eq('canal', 'whatsapp').eq('wa_id', tel).maybeSingle();
  // Freno al abuso: máximo 3 citas futuras en línea por celular, y 60 nuevas por hora en el negocio
  const ahora = new Date().toISOString();
  if (c) {
    const { count: futuras } = await sb.from('citas').select('id', { count: 'exact', head: true }).eq('contacto_id', c.id).eq('estado', 'agendada').gte('inicio', ahora);
    if ((futuras ?? 0) >= 3) redirect(`/agendar/${negocioId}?error=limite`);
  }
  const { count: hora } = await sb.from('citas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId).eq('origen', 'en_linea').gte('created_at', new Date(Date.now() - 3600e3).toISOString());
  if ((hora ?? 0) >= 60) redirect(`/agendar/${negocioId}?error=limite`);
  if (!c) ({ data: c } = await sb.from('contactos').insert({ negocio_id: negocioId, canal: 'whatsapp', wa_id: tel, nombre, origen: 'agenda_en_linea', etapa: 'negociando', temperatura: 'caliente', consentimiento_at: new Date().toISOString() }).select('id').single());
  // Ley 1581: autorización de tratamiento con la casilla del formulario
  await sb.from('consentimientos').insert({ negocio_id: negocioId, contacto_id: c!.id, aviso_version: AVISO_VERSION, aceptado: true, tipo: 'tratamiento', evidencia: 'Casilla del formulario de agenda en línea' });
  const { data: s } = servicioId ? await sb.from('servicios').select('nombre, duracion_min, primera_visita').eq('id', servicioId).eq('negocio_id', negocioId).eq('activo', true).maybeSingle() : { data: null };
  if (servicioId && !s) redirect(`/agendar/${negocioId}?error=datos`);
  const { count: previas } = await sb.from('citas').select('id', { count: 'exact', head: true }).eq('contacto_id', c!.id).neq('estado', 'cancelada');
  const cita = await reservar(sb, n as NegocioAgenda, { contacto_id: c!.id, inicio, servicio: s?.nombre ?? null, servicio_id: servicioId, minutos: s?.duracion_min, sede_id: sedeId,
    primera_visita: !!s?.primera_visita || !previas, origen: 'en_linea', titulo: `${s?.nombre ?? 'Cita'} · ${nombre}`, detalle: `Agendada en línea. Celular: +${tel}` });
  await sb.from('contactos').update({ fecha_cita: inicio.toISOString() }).eq('id', c!.id);
  await sb.from('alertas').insert({ negocio_id: negocioId, tipo: 'cita', detalle: `Nueva cita en línea: ${nombre} el ${textoHora(inicio)}${s ? ` (${s.nombre})` : ''}.` });
  redirect(`/llegada/${cita.codigo_llegada}?nueva=1`);
}

// Agendamiento en línea: el cliente elige servicio, sede y un horario libre
export default async function Agendar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ servicio?: string; sede?: string; desde?: string; error?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const r = await negocioConAgenda(id);
  if (!r) notFound();
  const { sb, n } = r;
  const [{ data: servicios }, { data: sedes }] = await Promise.all([
    sb.from('servicios').select('id, nombre, duracion_min, precio').eq('negocio_id', id).eq('activo', true).order('nombre'),
    sb.from('sedes').select('id, nombre, direccion').eq('negocio_id', id).eq('activa', true).order('principal', { ascending: false }),
  ]);
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(q.desde ?? '') ? new Date(`${q.desde}T00:00:00-05:00`) : new Date();
  const sede = q.sede ?? sedes?.[0]?.id ?? '';
  const horarios = await libres(sb, n as NegocioAgenda, desde, 12, sede || null).catch(() => [] as Date[]);
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <h1 className="text-4xl">Agenda tu cita en {n.nombre}</h1>
      {q.error === 'ocupado' && <p className="tarjeta mt-4 p-3 text-sm text-red-500">Ese horario se acaba de ocupar. Elige otro, por favor.</p>}
      {q.error === 'limite' && <p className="tarjeta mt-4 p-3 text-sm text-red-500">Ya tienes varias citas pendientes. Escríbenos por WhatsApp para cambiarlas.</p>}
      {q.error === 'espera' && <p className="tarjeta mt-4 p-3 text-sm text-red-500">{AVISO_LIMITE}</p>}
      {q.error === 'datos' && <p className="tarjeta mt-4 p-3 text-sm text-red-500">Revisa tu nombre, tu celular y la autorización de datos.</p>}
      <form className="tarjeta mt-6 grid gap-3 p-5 sm:grid-cols-3">
        <label className="sm:col-span-3"><span className="etiqueta">Servicio</span><select name="servicio" defaultValue={q.servicio} className="campo"><option value="">Cita general</option>{(servicios ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre} · {s.duracion_min} min{s.precio ? ` · ${pesos(Number(s.precio))}` : ''}</option>)}</select></label>
        {(sedes?.length ?? 0) > 1 && <label><span className="etiqueta">Sede</span><select name="sede" defaultValue={sede} className="campo">{sedes!.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>}
        <label><span className="etiqueta">Desde el día</span><input type="date" name="desde" defaultValue={q.desde} className="campo" /></label>
        <div className="flex items-end"><button className="boton boton-linea">Ver horarios</button></div>
      </form>
      <form action={agendar.bind(null, id)} className="tarjeta mt-4 space-y-4 p-5">
        <input type="hidden" name="servicio_id" value={q.servicio ?? ''} /><input type="hidden" name="sede_id" value={sede} />
        <fieldset><legend className="etiqueta">Horarios libres</legend>
          {!horarios.length ? <p className="text-sm text-suave">No hay horarios libres en los próximos días. Escríbenos por WhatsApp.</p> : (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{horarios.map((h) => (
              <label key={h.toISOString()} className="flex cursor-pointer items-center gap-2 rounded-lg border border-borde p-2 text-sm has-[:checked]:border-primario has-[:checked]:bg-primario-suave"><input type="radio" name="inicio" value={h.toISOString()} required />{textoHora(h)}</label>))}</div>)}
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="etiqueta">Tu nombre</span><input name="nombre" required className="campo" /></label>
          <label><span className="etiqueta">Tu celular (WhatsApp)</span><input name="telefono" required inputMode="tel" className="campo" placeholder="310 555 0101" /></label>
        </div>
        <label className="flex gap-2 text-xs text-suave"><input type="checkbox" name="autoriza" required />Autorizo a {n.razon_social || n.nombre} a tratar mis datos para agendar y atender mi cita, según la <a href="/privacidad" className="underline">política de tratamiento de datos</a> (Ley 1581 de 2012).</label>
        <button className="boton boton-primario" disabled={!horarios.length}>Confirmar cita</button>
      </form>
    </main>
  );
}
