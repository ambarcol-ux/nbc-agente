import { exigeMensajes } from '@/lib/guardia';
import { sesion, usuario } from '@/lib/supabase';
import ConectarWhatsapp from '@/components/ConectarWhatsapp';
import NumeroPrueba from '@/components/NumeroPrueba';

export default async function Whatsapp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const [{ data: n }, s] = await Promise.all([(await usuario()).from('negocios').select('wa_numero, estado').eq('id', id).single(), sesion()]);
  return (
    <div>
      <h1 className="mb-6 text-3xl">WhatsApp</h1>
      <ConectarWhatsapp negocioId={id} numero={n?.wa_numero ?? null} />
      {s?.esAdmin && n?.estado === 'pausado' && <NumeroPrueba negocioId={id} />}
    </div>
  );
}
