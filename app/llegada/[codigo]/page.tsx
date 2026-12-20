import { notFound } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { admin, sesion } from '@/lib/supabase';
import { textoHora } from '@/lib/agenda';
import { qr } from '@/lib/qr';

async function marcarLlegada(codigo: string) {
  'use server';
  const sb = admin();
  const { data: c } = await sb.from('citas').select('id, negocio_id, estado, inicio').eq('codigo_llegada', codigo).maybeSingle();
  if (!c || c.estado !== 'agendada') return;
  // Solo el equipo del negocio marca la llegada (el cliente solo muestra su código)
  const s = await sesion();
  if (!s || (!s.esAdmin && !s.negocioIds.includes(c.negocio_id))) return;
  await sb.from('citas').update({ estado: 'asistio', llegada_at: new Date().toISOString() }).eq('id', c.id);
  revalidatePath(`/llegada/${codigo}`);
}

// Llegada con QR: el cliente muestra este código y en la recepción lo escanean para marcar que llegó
export default async function Llegada({ params, searchParams }: { params: Promise<{ codigo: string }>; searchParams: Promise<{ nueva?: string }> }) {
  const { codigo } = await params;
  const { nueva } = await searchParams;
  const sb = admin();
  const { data: c } = await sb.from('citas').select('id, negocio_id, servicio, inicio, estado, llegada_at, primera_visita, contacto:contactos(nombre), negocio:negocios(nombre), sede:sedes(nombre, direccion)').eq('codigo_llegada', codigo).maybeSingle();
  if (!c) notFound();
  const s = await sesion().catch(() => null);
  const esEquipo = !!s && (s.esAdmin || s.negocioIds.includes(c.negocio_id));
  const url = `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/llegada/${codigo}`;
  const img = await qr(url);
  const neg = c.negocio as unknown as { nombre: string } | null, sede = c.sede as unknown as { nombre: string; direccion: string | null } | null, quien = c.contacto as unknown as { nombre: string | null } | null;
  return (
    <main className="mx-auto max-w-md px-5 py-10 text-center">
      {nueva && <p className="tarjeta mb-4 p-3 text-sm">¡Tu cita quedó agendada! Guarda esta página o una captura.</p>}
      <h1 className="text-3xl">{neg?.nombre}</h1>
      <p className="mt-2 text-lg">{c.servicio ?? 'Cita'} · {textoHora(new Date(c.inicio))}</p>
      <p className="text-sm text-suave">{quien?.nombre}{sede ? ` · ${sede.nombre}${sede.direccion ? `, ${sede.direccion}` : ''}` : ''}{c.primera_visita ? ' · primera visita' : ''}</p>
      <img src={img} alt="Código QR de llegada" className="mx-auto mt-6 w-60 rounded-xl" />
      <p className="mt-2 text-xs text-suave">Muestra este código al llegar.</p>
      <p className="mt-4"><span className="chip">{c.estado === 'asistio' ? `Llegada registrada ${c.llegada_at ? new Date(c.llegada_at).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' }) : ''}` : c.estado === 'cancelada' ? 'Cita cancelada' : 'Agendada'}</span></p>
      {esEquipo && c.estado === 'agendada' && <form action={marcarLlegada.bind(null, codigo)} className="mt-6"><button className="boton boton-primario">Registrar llegada</button></form>}
    </main>
  );
}
