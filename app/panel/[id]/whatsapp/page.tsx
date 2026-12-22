import { sesion, usuario } from '@/lib/supabase';
import AppPropia from '@/components/AppPropia';
import ConectarWhatsapp from '@/components/ConectarWhatsapp';
import NumeroPrueba from '@/components/NumeroPrueba';
import { verificacionDe } from '@/lib/whatsapp';

export default async function Whatsapp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ data: n }, s] = await Promise.all([(await usuario()).from('negocios').select('wa_numero, estado').eq('id', id).single(), sesion()]);
  return (
    <div>
      <h1 className="mb-6 text-3xl">WhatsApp</h1>
      <ConectarWhatsapp negocioId={id} numero={n?.wa_numero ?? null} />
      {s?.esAdmin && n?.estado === 'pausado' && <NumeroPrueba negocioId={id} />}
      {s?.esAdmin && n && n.estado !== 'pausado' && process.env.IA_CLAVES_SECRETO && (
        <AppPropia negocioId={id} webhook={`${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/api/whatsapp/webhook/${id}`} verificacion={verificacionDe(id)} />
      )}
    </div>
  );
}
