import { exigeMensajes } from '@/lib/guardia';
import { usuario, sesion } from '@/lib/supabase';
import Accion from '@/components/Accion';
import Contestar from '@/components/Contestar';
import { activar } from '@/app/admin/acciones';

export default async function Pruebas({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const sb = await usuario();
  const s = await sesion();
  const [{ data: n }, { data: pruebas }] = await Promise.all([
    sb.from('negocios').select('estado, agente_activo, wa_numero').eq('id', id).single(),
    sb.from('pruebas').select('id, pregunta, respuesta_agente, aprobada, comentario').eq('negocio_id', id).order('created_at'),
  ]);
  const aprobadas = pruebas?.filter((p) => p.aprobada).length ?? 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto"><h1 className="text-3xl">Pruebas antes de activar</h1><p className="text-sm text-suave">20 preguntas como las de tus clientes y lo que respondería el agente. Aprueba o comenta.</p></div>
        <Accion url="/api/pruebas" cuerpo={{ negocio_id: id }} clase="boton boton-linea">Generar 20 preguntas</Accion>
        {s?.esAdmin && !n?.agente_activo && (
          <form action={activar}><input type="hidden" name="negocio_id" value={id} /><button className="boton boton-primario" disabled={!n?.wa_numero}>Activar agente</button></form>
        )}
      </div>
      <p className="chip">{aprobadas} de {pruebas?.length ?? 0} aprobadas · {n?.agente_activo ? 'Agente activo' : 'Agente apagado'}</p>
      <div className="space-y-3">
        {pruebas?.map((p) => (
          <div key={p.id} className={`tarjeta p-4 ${p.aprobada === false ? 'border-red-400/50' : p.aprobada ? 'border-primario/50' : ''}`}>
            <p className="text-sm text-suave">Cliente: {p.pregunta}</p>
            <p className="mt-2 whitespace-pre-wrap">{p.respuesta_agente}</p>
            {p.comentario && <p className="mt-2 text-sm text-primario-oscuro">Comentario: {p.comentario}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Accion url="/api/pruebas" metodo="PATCH" cuerpo={{ id: p.id, negocio_id: id, aprobada: true }} clase="boton boton-primario text-sm">Está bien</Accion>
              <Accion url="/api/pruebas" metodo="PATCH" cuerpo={{ id: p.id, negocio_id: id, aprobada: false }}>Hay que corregir</Accion>
            </div>
            {p.aprobada === false && <Contestar url="/api/pruebas" metodo="PATCH" cuerpo={{ id: p.id, negocio_id: id, aprobada: false }} boton="Guardar comentario" inicial={p.comentario ?? ''} />}
          </div>
        ))}
      </div>
    </div>
  );
}
