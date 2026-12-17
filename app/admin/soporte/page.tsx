import { usuario } from '@/lib/supabase';
import { estadoTicket } from '../acciones';

const horas = (a: string, b?: string | null) => b ? ((new Date(b).getTime() - new Date(a).getTime()) / 3600e3).toFixed(1) + ' h' : '—';

export default async function SoporteAdmin() {
  const { data } = await (await usuario()).from('tickets').select('id, asunto, detalle, canal, prioridad, estado, created_at, primera_respuesta_at, resuelto_at, negocio:negocios(nombre, plan)').order('created_at', { ascending: false }).limit(200);
  const abiertos = data?.filter((t) => t.estado !== 'resuelto') ?? [];
  return (
    <div>
      <h1 className="text-3xl">Solicitudes de soporte</h1>
      <p className="text-sm text-suave">{abiertos.length} abiertas · Fallas críticas: máximo 2 horas hábiles.</p>
      <table className="mt-6 w-full text-left text-sm">
        <thead className="text-suave"><tr><th className="py-2">Cliente</th><th>Solicitud</th><th>Primera respuesta</th><th>Resuelto en</th><th>Estado</th></tr></thead>
        <tbody>
          {data?.map((t) => {
            const n = t.negocio as unknown as { nombre: string; plan: string } | null;
            return (
              <tr key={t.id} className="border-t border-borde align-top">
                <td className="py-3">{n?.nombre}<p className="text-xs text-suave">{n?.plan}</p></td>
                <td>{t.prioridad === 'critica' && <span className="chip mr-1 bg-red-900 text-red-200">crítica</span>}{t.asunto}<p className="text-xs text-suave">{t.detalle} · {t.canal}</p></td>
                <td>{horas(t.created_at, t.primera_respuesta_at)}</td>
                <td>{horas(t.created_at, t.resuelto_at)}</td>
                <td><form action={estadoTicket} className="flex gap-1"><input type="hidden" name="id" value={t.id} />
                  <select name="estado" defaultValue={t.estado} className="campo py-1 text-xs"><option value="abierto">abierto</option><option value="en_proceso">en proceso</option><option value="resuelto">resuelto</option></select>
                  <button className="boton boton-linea py-1 text-xs">OK</button></form></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
