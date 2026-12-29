import { guardia, exigeMensajes } from '@/lib/guardia';
import { PREGUNTAS_JEFE } from '@/lib/asistente-consultas';
import SinModulo from '@/components/SinModulo';
import AsistenteJefe from '@/components/AsistenteJefe';

// Asistente del jefe: preguntas en sus palabras sobre lotes, ventas, pagos y vendedores
export default async function Asistente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const { activo } = await guardia(id, 'lotes');
  if (!activo) return <SinModulo negocioId={id} modulo="lotes" />;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div><h1 className="text-3xl">Asistente</h1><p className="text-sm text-suave">Responde con los datos de hoy. Solo consulta: no cambia nada ni les escribe a tus clientes.</p></div>
      <AsistenteJefe negocioId={id} preguntas={PREGUNTAS_JEFE} />
    </div>
  );
}
