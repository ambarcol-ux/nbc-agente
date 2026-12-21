import { notFound } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { admin } from '@/lib/supabase';
import { historial } from '@/lib/contratos';
import { modulosNegocio } from '@/lib/api';
import { sincronizarVenta } from '@/lib/lotes-servidor';
import { DocumentoContrato } from '@/components/DocumentoContrato';
import Firma from '@/components/Firma';
import Imprimir from '@/components/Imprimir';

async function firmar(token: string, f: FormData) {
  'use server';
  const sb = admin();
  const { data: c } = await sb.from('contratos').select('id, negocio_id, estado').eq('token_firma', token).maybeSingle();
  const firma = String(f.get('firma') || '');
  if (!c || c.estado !== 'enviado' || !firma.startsWith('data:image/png;base64,') || firma.length > 400_000 || f.get('acepta') !== 'on') return;
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  await sb.from('contratos').update({ estado: 'firmado', firma_png: firma, firmado_at: new Date().toISOString(), firmado_ip: ip, firmado_agente: h.get('user-agent')?.slice(0, 300) ?? null }).eq('id', c.id);
  await historial(sb, c.negocio_id, c.id, 'Firmado por el cliente', ip ? `IP ${ip}` : undefined);
  await sb.from('alertas').insert({ negocio_id: c.negocio_id, tipo: 'contrato', detalle: 'Un cliente firmó su contrato.' });
  // Si es la promesa de un lote, la firma confirma la venta
  const { data: vl } = await sb.from('ventas_lote').select('id').eq('contrato_id', c.id).maybeSingle();
  if (vl) await sincronizarVenta(sb, c.negocio_id, vl.id);
  revalidatePath(`/firmar/${token}`);
}

// Firma digital del contrato desde el celular del cliente
export default async function Firmar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sb = admin();
  const { data: c } = await sb.from('contratos').select('*, negocio:negocios(nombre, plan)').eq('token_firma', token).maybeSingle();
  if (!c || c.estado === 'borrador' || c.estado === 'anulado') notFound();
  const n = c.negocio as unknown as { nombre: string; plan: string };
  if (!(await modulosNegocio(sb, c.negocio_id, n.plan)).has('contratos')) notFound();
  const { data: abonos } = await sb.from('abonos').select('valor, fecha').eq('contrato_id', c.id);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <DocumentoContrato negocio={n.nombre} c={c} abonos={abonos ?? []} />
      {c.estado === 'firmado' ? <div className="no-print tarjeta flex items-center justify-between p-5"><p>Contrato firmado. Puedes guardarlo en PDF.</p><Imprimir texto="Descargar PDF" /></div> : (
        <form action={firmar.bind(null, token)} className="no-print tarjeta space-y-4 p-5">
          <h2 className="text-2xl">Firma aquí</h2>
          <Firma />
          <label className="flex gap-2 text-sm"><input type="checkbox" name="acepta" required />Leí el contrato y acepto sus condiciones. Firmo como {c.cliente_nombre}.</label>
          <button className="boton boton-primario">Firmar contrato</button>
        </form>
      )}
    </main>
  );
}
