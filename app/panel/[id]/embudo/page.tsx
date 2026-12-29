import { exigeMensajes } from '@/lib/guardia';
import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { permiso } from '@/lib/api';
import { usuario } from '@/lib/supabase';
import { pesos } from '@/lib/planes';

const ETAPAS = [['nuevo', 'Nuevo'], ['conversando', 'Conversando'], ['interesado', 'Interesado'], ['negociando', 'Negociando'], ['ganado', 'Ganado'], ['perdido', 'Perdido']] as const;
const COLOR: Record<string, string> = { caliente: 'text-red-300', tibio: 'text-amber-200', frio: 'text-sky-300' };

async function mover(negocioId: string, contactoId: string, etapa: string) {
  'use server';
  const p = await permiso(negocioId);
  if (!p) return;
  await p.sb.from('contactos').update({ etapa }).eq('id', contactoId).eq('negocio_id', negocioId);
  revalidatePath(`/panel/${negocioId}/embudo`);
}

// Embudo de ventas: cada cliente en su etapa, con temperatura, canal y valor
export default async function Embudo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const { data } = await (await usuario()).from('contactos').select('id, nombre, wa_id, canal, etapa, temperatura, valor_venta, fecha_cita, ultimo_mensaje_at')
    .eq('negocio_id', id).order('ultimo_mensaje_at', { ascending: false }).limit(600);
  const contactos = data ?? [];
  return (
    <div>
      <h1 className="mb-2 text-3xl">Embudo de ventas</h1>
      <p className="mb-6 text-sm text-suave">El agente mueve a cada cliente según la conversación. Tú también puedes moverlo.</p>
      <div className="grid gap-3 overflow-x-auto md:grid-cols-6">
        {ETAPAS.map(([clave, nombre], i) => {
          const col = contactos.filter((c) => c.etapa === clave);
          const total = col.reduce((s, c) => s + Number(c.valor_venta ?? 0), 0);
          return (
            <section key={clave} className="tarjeta min-w-48 p-3">
              <h2 className="text-lg">{nombre} <span className="text-sm text-suave">· {col.length}</span></h2>
              {total > 0 && <p className="text-xs text-primario-oscuro">{pesos(total)}</p>}
              <ul className="mt-3 space-y-2">
                {col.slice(0, 60).map((c) => (
                  <li key={c.id} className="rounded-lg border border-borde p-2 text-sm">
                    <Link href={`/panel/${id}/conversaciones?c=${c.id}`} className="block font-medium">{c.nombre ?? (c.canal === 'whatsapp' ? `+${c.wa_id}` : c.canal)}</Link>
                    <p className="text-xs text-suave"><span className={COLOR[c.temperatura ?? ''] ?? ''}>{c.temperatura ?? 'sin temperatura'}</span> · {c.canal}{c.fecha_cita ? ` · cita ${new Date(c.fecha_cita).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}` : ''}</p>
                    <div className="mt-1 flex gap-2 text-xs">
                      {i > 0 && <form action={mover.bind(null, id, c.id, ETAPAS[i - 1][0])}><button className="text-suave hover:text-texto">← {ETAPAS[i - 1][1]}</button></form>}
                      {i < ETAPAS.length - 1 && <form action={mover.bind(null, id, c.id, ETAPAS[i + 1][0])}><button className="text-suave hover:text-texto">{ETAPAS[i + 1][1]} →</button></form>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
