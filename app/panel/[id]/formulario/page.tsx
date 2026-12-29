import { exigeMensajes } from '@/lib/guardia';
import { usuario } from '@/lib/supabase';
import Formulario from '@/components/Formulario';
import type { Datos } from '@/lib/formulario';

export default async function PaginaFormulario({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const sb = await usuario();
  const [{ data: n }, { data: f }] = await Promise.all([
    sb.from('negocios').select('plan, sector, nombre').eq('id', id).single(),
    sb.from('formularios').select('datos, paso_actual, enviado_at').eq('negocio_id', id).maybeSingle(),
  ]);
  return (
    <div>
      <h1 className="text-3xl">Formulario de implementación</h1>
      <p className="mb-6 text-suave">Unos 30 minutos. Se guarda solo: puedes salir y volver cuando quieras.</p>
      <Formulario negocioId={id} plan={n!.plan} sector={n!.sector} datosIniciales={(f?.datos ?? { nombre: n!.nombre }) as Datos} pasoInicial={f?.paso_actual ?? 1} enviado={!!f?.enviado_at} />
    </div>
  );
}
