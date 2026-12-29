import { exigeMensajes } from '@/lib/guardia';
import { usuario } from '@/lib/supabase';
import Subir from '@/components/Subir';
import Accion from '@/components/Accion';
import Contestar from '@/components/Contestar';
import CambiosRapidos from '@/components/CambiosRapidos';

export default async function Conocimiento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const sb = await usuario();
  const [{ data: sinResp }, { data: pendientes }, { data: aprobadas }, { data: kb }, { data: form }] = await Promise.all([
    sb.from('sin_respuesta').select('id, pregunta, created_at').eq('negocio_id', id).is('resuelta_at', null).order('created_at', { ascending: false }),
    sb.from('preguntas').select('id, pregunta, respuesta, origen').eq('negocio_id', id).eq('aprobada', false).order('created_at'),
    sb.from('preguntas').select('id, pregunta, respuesta, origen').eq('negocio_id', id).eq('aprobada', true).order('created_at', { ascending: false }).limit(100),
    sb.from('conocimiento').select('id, tipo, titulo, created_at').eq('negocio_id', id).order('created_at', { ascending: false }),
    sb.from('formularios').select('datos, paso_actual').eq('negocio_id', id).maybeSingle(),
  ]);
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl">Lo que el agente no supo responder</h1>
        <p className="text-sm text-suave">Contéstalas aquí con un toque y desde ahí el agente las sabe.</p>
        <div className="mt-4 space-y-3">
          {sinResp?.map((q) => <div key={q.id} className="tarjeta p-4"><p>{q.pregunta}</p><Contestar url="/api/sin-respuesta" cuerpo={{ id: q.id, negocio_id: id }} boton="Enseñar" /></div>)}
          {!sinResp?.length && <p className="text-sm text-suave">Nada pendiente. 🎉</p>}
        </div>
      </section>

      {!!pendientes?.length && (
        <section>
          <h2 className="text-2xl">Para revisar ({pendientes.length})</h2>
          <p className="text-sm text-suave">Salieron de tu catálogo o página. Corrige si hace falta y apruébalas.</p>
          <div className="mt-4 space-y-3">
            {pendientes.map((q) => (
              <div key={q.id} className="tarjeta p-4">
                <p className="font-medium">{q.pregunta}</p>
                <Contestar url="/api/preguntas" metodo="PATCH" cuerpo={{ id: q.id, negocio_id: id }} inicial={q.respuesta ?? ''} boton="Corregir" />
                <div className="mt-2 flex gap-2">
                  <Accion url="/api/preguntas" metodo="PATCH" cuerpo={{ id: q.id, negocio_id: id, aprobada: true }} clase="boton boton-primario text-sm">Aprobar</Accion>
                  <Accion url="/api/preguntas" metodo="DELETE" cuerpo={{ id: q.id, negocio_id: id }}>Quitar</Accion>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Subir negocioId={id} />
        <CambiosRapidos negocioId={id} datos={(form?.datos ?? {}) as Record<string, string>} paso={form?.paso_actual ?? 1} />
      </div>

      <section className="grid gap-6 lg:grid-cols-2">
        <div><h2 className="text-2xl">Documentos cargados</h2>
          <ul className="mt-3 space-y-1 text-sm">{kb?.map((k) => <li key={k.id}><span className="chip mr-2">{k.tipo}</span>{k.titulo}</li>)}{!kb?.length && <li className="text-suave">Todavía nada.</li>}</ul></div>
        <div><h2 className="text-2xl">Preguntas que ya sabe ({aprobadas?.length ?? 0})</h2>
          <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto text-sm">{aprobadas?.map((q) => <li key={q.id} className="tarjeta p-3"><p className="font-medium">{q.pregunta}</p><p className="text-suave">{q.respuesta}</p></li>)}</ul></div>
      </section>
    </div>
  );
}
