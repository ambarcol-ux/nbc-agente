import { notFound } from 'next/navigation';
import { admin } from '@/lib/supabase';
import Marcador from '@/components/Marcador';

// Página del QR impreso en cada sede: los empleados marcan entrada y salida desde su celular
export default async function MarcarSede({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const { data: s } = await admin().from('sedes').select('id, nombre, activa, negocio:negocios(nombre)').eq('codigo_marcacion', codigo).maybeSingle();
  if (!s || !s.activa) notFound();
  const n = s.negocio as unknown as { nombre: string } | null;
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <p className="text-center text-sm text-suave">Asistencia</p>
      <h1 className="text-center text-3xl">{n?.nombre}</h1>
      <p className="mb-6 text-center text-lg">{s.nombre}</p>
      <Marcador codigo={codigo} />
      <p className="mt-6 text-center text-xs text-suave">Tus datos se tratan según la Ley 1581 de 2012 y la política de privacidad del negocio. La ubicación solo se guarda junto a cada marcación.</p>
    </main>
  );
}
