import { usuario } from '@/lib/supabase';
import NuevoTicket from '@/components/NuevoTicket';
import AsistenteSoporte from '@/components/AsistenteSoporte';
import Link from 'next/link';
import { PLANES, type Plan } from '@/lib/planes';

export default async function Soporte({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await usuario();
  const [{ data: n }, { data: tickets }] = await Promise.all([
    sb.from('negocios').select('plan, agencia:agencias(whatsapp_soporte)').eq('id', id).single(),
    sb.from('tickets').select('id, asunto, estado, prioridad, created_at, primera_respuesta_at').eq('negocio_id', id).neq('canal', 'sistema').order('created_at', { ascending: false }),
  ]);
  const p = PLANES[n!.plan as Plan];
  const wa = (n!.agencia as unknown as { whatsapp_soporte: string | null } | null)?.whatsapp_soporte;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <h1 className="text-3xl">Soporte</h1>
        <p className="text-suave">Lunes a viernes de 8 a. m. a 6 p. m. Tu plan {p.nombre}: respuesta en {p.respuestaSoporte} y {p.cambiosMes} cambio(s) de información al mes hechos por nosotros.{p.mensajes ? ' Si el agente deja de responder, lo atendemos en máximo 2 horas hábiles.' : ''}</p>
        {wa && <a className="boton boton-linea" href={`https://wa.me/${wa}`}>Escribir a soporte por WhatsApp</a>}
        {p.mensajes && <AsistenteSoporte negocioId={id} />}
        <p className="text-sm text-suave">¿Prefieres un video? Mira el <Link href={`/panel/${id}/ayuda`} className="underline">centro de ayuda</Link>.</p>
        <NuevoTicket negocioId={id} mensajes={p.mensajes} />
      </div>
      <div>
        <h2 className="text-2xl">Tus solicitudes</h2>
        <ul className="mt-3 space-y-2">
          {tickets?.map((t) => <li key={t.id} className="tarjeta p-3 text-sm"><p className="flex justify-between"><span>{t.asunto}</span><span className="chip">{t.estado}</span></p><p className="text-xs text-suave">{new Date(t.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}{t.prioridad === 'critica' ? ' · crítica' : ''}</p></li>)}
          {!tickets?.length && <li className="text-sm text-suave">Sin solicitudes.</li>}
        </ul>
      </div>
    </div>
  );
}
