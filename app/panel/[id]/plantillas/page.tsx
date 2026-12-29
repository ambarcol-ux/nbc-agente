import { exigeMensajes } from '@/lib/guardia';
import Link from 'next/link';
import NuevaPlantilla from '@/components/NuevaPlantilla';
import Refrescar from '@/components/Refrescar';
import { permiso } from '@/lib/api';
import { DEMO } from '@/lib/demo';
import { CATEGORIAS_PLANTILLA, errorDeMeta, ESTADOS_PLANTILLA, IDIOMAS_PLANTILLA, type PlantillaMeta } from '@/lib/plantillas';
import { admin } from '@/lib/supabase';
import { listarPlantillas } from '@/lib/whatsapp';

async function traer(id: string): Promise<{ conectado: boolean; lista: PlantillaMeta[]; error?: string }> {
  if (!(await permiso(id))) return { conectado: false, lista: [] };
  if (DEMO) return { conectado: true, lista: ((await admin().from('plantillas_demo').select('*').eq('negocio_id', id)).data ?? []) as unknown as PlantillaMeta[] };
  const { data: n, error } = await admin().from('negocios').select('waba_id, wa_token').eq('id', id).single();
  if (error) return { conectado: true, lista: [], error: 'No se pudo leer la conexión de WhatsApp. Recarga la página.' };
  if (!n.waba_id || !n.wa_token) return { conectado: false, lista: [] };
  try { return { conectado: true, lista: await listarPlantillas(n.waba_id, n.wa_token) }; }
  catch (e) { console.error('[plantillas]', id, (e as Error).message); return { conectado: true, lista: [], error: errorDeMeta(e) }; }
}

// Plantillas de WhatsApp: se crean aquí y el estado se lee de Meta cada vez
export default async function Plantillas({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const { conectado, lista, error } = await traer(id);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Plantillas de WhatsApp</h1>
      <p className="max-w-3xl text-sm text-suave">Son los mensajes que puedes enviar cuando el cliente no te ha escrito en las últimas 24 horas. Meta revisa cada una antes de que la uses.</p>
      {!conectado ? (
        <div className="tarjeta max-w-2xl space-y-3 p-6"><p>Conecta primero el número de WhatsApp de la empresa.</p><Link href={`/panel/${id}/whatsapp`} className="boton boton-primario">Conectar WhatsApp</Link></div>
      ) : (
        <>
          <NuevaPlantilla negocioId={id} />
          <section className="tarjeta p-6">
            <h2 className="mb-3 text-xl">Tus plantillas</h2>
            {error ? <p role="alert" className="text-sm text-caliente">{error}</p>
              : !lista.length ? <p className="text-sm text-suave">Todavía no hay plantillas.</p>
              : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-suave"><tr><th className="py-2">Nombre</th><th>Mensaje</th><th>Categoría</th><th>Idioma</th><th>Estado</th></tr></thead>
                    <tbody>{lista.map((p) => {
                      const e = ESTADOS_PLANTILLA[p.status] ?? { nombre: p.status, punto: 'bg-suave' };
                      return (
                        <tr key={p.id} className="border-t border-borde align-top">
                          <td className="py-3 font-medium">{p.name}</td>
                          <td className="min-w-64 py-3 whitespace-pre-line text-suave">{p.components?.find((c) => c.type === 'BODY')?.text}</td>
                          <td className="py-3">{CATEGORIAS_PLANTILLA[p.category as keyof typeof CATEGORIAS_PLANTILLA] ?? p.category}</td>
                          <td className="py-3">{IDIOMAS_PLANTILLA[p.language as keyof typeof IDIOMAS_PLANTILLA] ?? p.language}</td>
                          <td className="py-3 whitespace-nowrap"><span className={`punto mr-1.5 ${e.punto}`} />{e.nombre}</td>
                        </tr>);
                    })}</tbody>
                  </table>
                </div>
              )}
            {lista.some((p) => p.status === 'REJECTED') && <p className="mt-3 text-sm text-suave">Meta envía por correo el motivo de cada rechazo. Corrige el texto y créala con otro nombre.</p>}
          </section>
          {lista.some((p) => p.status === 'PENDING') && <Refrescar segundos={60} />}
        </>
      )}
    </div>
  );
}
