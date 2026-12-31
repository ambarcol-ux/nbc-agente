import { exigeMensajes } from '@/lib/guardia';
import { admin, sesion, usuario } from '@/lib/supabase';
import { modulosNegocio, permisoDueno } from '@/lib/api';
import SoloDueno from '@/components/SoloDueno';
import Link from 'next/link';
import { MODULOS } from '@/lib/modulos';
import ConectarRedes from '@/components/ConectarRedes';
import ConectarTiktok from '@/components/ConectarTiktok';
import { tiktokListo } from '@/lib/tiktok';
import { guardarAgenda, desconectarGoogle, guardarPasarela } from './acciones';

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export default async function Integraciones({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ google?: string; tiktok?: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const { google, tiktok } = await searchParams;
  const { data: v } = await (await usuario()).from('negocios').select('id, plan').eq('id', id).single();
  if (!v) return null;
  const modulos = await modulosNegocio(await usuario(), id, v.plan);
  // Columnas privadas (tokens y llaves): se leen en el servidor y solo se muestra si están conectadas
  const { data: n } = await admin().from('negocios').select('fb_page_id, ig_id, page_token, google_refresh_token, google_calendario, agenda, pasarela, pasarela_llave').eq('id', id).single();
  const verTiktok = tiktokListo() || (await sesion())?.esAdmin;
  const { data: cuentaTt } = verTiktok ? await admin().from('tiktok_cuentas').select('usuario, renovacion_vence_at').eq('negocio_id', id).maybeSingle() : { data: null };
  const agenda = (n?.agenda ?? { duracion_min: 60, dias: [1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '18:00' }) as { duracion_min: number; dias: number[]; desde: string; hasta: string };
  const sitio = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
  const avisoPago = n?.pasarela ? `${sitio}/api/pagos/${n.pasarela}?n=${id}` : '';

  const dueno = !!(await permisoDueno(id));
  const redes = n?.page_token ? `Conectado${n.ig_id ? ' · Instagram y Messenger' : ' · Messenger'}` : null;

  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Integraciones</h1>
      {dueno ? <ConectarRedes negocioId={id} actual={redes} /> : <SoloDueno titulo="Instagram y Messenger" estado={redes ?? 'Sin conectar'} />}
      {verTiktok && (dueno ? <ConectarTiktok negocioId={id} listo={tiktokListo()} cuenta={cuentaTt} aviso={tiktok} /> : <SoloDueno titulo="TikTok" estado={cuentaTt ? 'Conectado' : 'Sin conectar'} />)}

      {!modulos.has('agenda') ? <section className="tarjeta p-6"><h2 className="text-2xl">Agenda de citas (Google Calendar)</h2><p className="mt-2 text-sm text-suave">Viene con el módulo {MODULOS.agenda.nombre}. <Link href={`/panel/${id}/modulos`} className="underline">Ver módulos</Link></p></section> : <section className="tarjeta p-6">
        <h2 className="text-2xl">Agenda de citas (Google Calendar)</h2>
        <p className="mt-2 text-sm text-suave">Opcional: sin Google Calendar el agente usa la agenda interna del panel.</p>
        <p className="mt-2 text-sm text-suave">El agente ofrece en el chat solo los horarios libres de tu calendario y deja la cita creada.</p>
        {google === 'ok' && <p className="mt-2 text-sm text-primario-oscuro">¡Google Calendar conectado!</p>}
        {google === 'error' && <p className="mt-2 text-sm text-red-300">No se pudo conectar Google Calendar. Inténtalo de nuevo.</p>}
        {!dueno ? <p className="mt-3 text-sm text-suave"><span className="chip">{n?.google_refresh_token ? 'Conectado' : 'Sin conectar'}</span> Solo el dueño del negocio puede cambiar esta conexión.</p> : n?.google_refresh_token
          ? <form action={desconectarGoogle.bind(null, id)} className="mt-3"><span className="chip">Conectado</span> <button className="ml-2 text-sm text-suave underline">Desconectar</button></form>
          : <a href={`/api/google/conectar?n=${id}`} className="boton boton-primario mt-4">Conectar Google Calendar</a>}
        <form action={guardarAgenda.bind(null, id)} className="mt-5 grid gap-3 sm:grid-cols-4">
          <label><span className="etiqueta">Duración de cada cita (min)</span><input name="duracion" type="number" min={15} step={15} defaultValue={agenda.duracion_min} className="campo" /></label>
          <label><span className="etiqueta">Desde</span><input name="desde" type="time" defaultValue={agenda.desde} className="campo" /></label>
          <label><span className="etiqueta">Hasta</span><input name="hasta" type="time" defaultValue={agenda.hasta} className="campo" /></label>
          <label><span className="etiqueta">Calendario</span><input name="calendario" defaultValue={n?.google_calendario ?? 'primary'} disabled={!dueno} className="campo" /></label>
          <div className="flex flex-wrap gap-3 sm:col-span-4">{DIAS.map((d, i) => <label key={d} className="flex items-center gap-1 text-sm"><input type="checkbox" name="dias" value={i} defaultChecked={agenda.dias.includes(i)} />{d}</label>)}</div>
          <button className="boton boton-linea sm:col-span-1">Guardar horario</button>
        </form>
      </section>}

      {!modulos.has('pagos') ? <section className="tarjeta p-6"><h2 className="text-2xl">Enlace de pago en el chat</h2><p className="mt-2 text-sm text-suave">Viene con el módulo {MODULOS.pagos.nombre}. <Link href={`/panel/${id}/modulos`} className="underline">Ver módulos</Link></p></section> : !dueno ? <SoloDueno titulo="Enlace de pago en el chat" estado={n?.pasarela ? 'Conectado' : 'Sin conectar'} /> : <section className="tarjeta p-6">
        <h2 className="text-2xl">Enlace de pago en el chat</h2>
        <p className="mt-2 text-sm text-suave">Cuando el cliente decide comprar, el agente le envía un enlace de pago y la venta queda registrada al confirmarse el pago. El dinero llega directo a tu cuenta de la pasarela.</p>
        <form action={guardarPasarela.bind(null, id)} className="mt-4 grid gap-3 sm:grid-cols-3">
          <label><span className="etiqueta">Pasarela</span>
            <select name="pasarela" defaultValue={n?.pasarela ?? ''} className="campo"><option value="">Ninguna</option><option value="wompi">Wompi</option><option value="bold">Bold</option><option value="mercadopago">Mercado Pago</option></select></label>
          <label><span className="etiqueta">Llave privada {n?.pasarela_llave ? '(guardada; escribe para cambiarla)' : ''}</span><input name="llave" type="password" autoComplete="off" className="campo" /></label>
          <label><span className="etiqueta">Secreto de eventos (Wompi o Bold)</span><input name="secreto" type="password" autoComplete="off" className="campo" /></label>
          <button className="boton boton-linea">Guardar</button>
        </form>
        {avisoPago && <p className="mt-4 text-sm text-suave">En tu pasarela, configura esta dirección de eventos o webhooks: <code className="text-primario-oscuro">{avisoPago}</code></p>}
      </section>}
    </div>
  );
}
