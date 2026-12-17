import { usuario } from '@/lib/supabase';
import ConectarWhatsapp from '@/components/ConectarWhatsapp';

export default async function Whatsapp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: n } = await (await usuario()).from('negocios').select('wa_numero').eq('id', id).single();
  return <div><h1 className="mb-6 text-3xl">WhatsApp</h1><ConectarWhatsapp negocioId={id} numero={n?.wa_numero ?? null} /></div>;
}
