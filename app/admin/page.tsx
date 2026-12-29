import Link from 'next/link';
import { usuario } from '@/lib/supabase';
import { PLANES, pesos, type Plan } from '@/lib/planes';
import { pausar, guardarNegocio } from './acciones';
import { SECTORES } from '@/lib/formulario';

// Costos estimados (ajustables por variables de entorno) para medir margen y cobrar extras
// La IA no cuenta aquí: cada empresa la paga en su propia cuenta de Anthropic
const COP_VOZ_MIN = Number(process.env.COSTO_COP_VOZ_MIN ?? 200); // responder con voz (ElevenLabs)
const COP_ESCUCHA_MIN = Number(process.env.COSTO_COP_ESCUCHA_MIN ?? 3); // pasar notas de voz a texto (Groq, US$0,04 la hora)

export default async function Clientes() {
  const sb = await usuario();
  const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
  const [{ data: negocios }, { data: consumo }, { data: alertas }, { count: criticos }] = await Promise.all([
    sb.from('negocios').select('id, nombre, plan, sector, estado, agente_activo, wa_numero, ultimo_mensaje_at, plantilla_seguimiento, plantilla_reporte, meta_ads_cuenta').order('created_at', { ascending: false }),
    sb.from('consumo').select('negocio_id, tipo, cantidad').gte('created_at', inicio.toISOString()),
    sb.from('alertas').select('id, negocio_id, tipo, detalle, created_at').eq('atendida', false).order('created_at', { ascending: false }).limit(10),
    sb.from('tickets').select('id', { count: 'exact', head: true }).eq('prioridad', 'critica').neq('estado', 'resuelto'),
  ]);
  const uso = (id: string, tipo: string) => (consumo ?? []).filter((c) => c.negocio_id === id && c.tipo === tipo).reduce((s, c) => s + Number(c.cantidad), 0);
  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="text-sm text-suave">Clientes activos</p><p className="font-serif text-4xl">{negocios?.filter((n) => n.estado === 'activo').length ?? 0}</p></div>
        <div className="tarjeta p-5"><p className="text-sm text-suave">En implementación</p><p className="font-serif text-4xl">{negocios?.filter((n) => ['formulario', 'configuracion', 'pruebas'].includes(n.estado)).length ?? 0}</p></div>
        <Link href="/admin/soporte" className="tarjeta p-5"><p className="text-sm text-suave">Fallas críticas abiertas</p><p className={`font-serif text-4xl ${criticos ? 'text-red-400' : ''}`}>{criticos ?? 0}</p></Link>
      </div>
      {!!alertas?.length && <div className="tarjeta p-5"><h2 className="text-2xl">Alertas</h2>{alertas.map((a) => <p key={a.id} className="mt-1 text-sm"><span className="chip mr-2">{a.tipo}</span>{a.detalle}</p>)}</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="text-suave"><tr><th className="py-2">Cliente</th><th>Plan</th><th>Estado</th><th>Conversaciones del mes</th><th>Voz (min)</th><th>Costo técnico estimado</th><th></th></tr></thead>
          <tbody>
            {negocios?.map((n) => {
              const p = PLANES[n.plan as Plan];
              const encendido = p.mensajes ? n.agente_activo : n.estado === 'activo';
              const conv = uso(n.id, 'conversacion');
              const escuchaMin = uso(n.id, 'voz_stt_seg') / 60, hablaMin = uso(n.id, 'voz_tts_car') / 900;
              const vozMin = escuchaMin + hablaMin;
              const costo = escuchaMin * COP_ESCUCHA_MIN + hablaMin * COP_VOZ_MIN;
              const extra = Math.max(0, conv - p.conversaciones) * p.extraConversacion;
              return (
                <tr key={n.id} className="border-t border-borde align-top">
                  <td className="py-3"><Link href={`/panel/${n.id}`} className="font-medium">{n.nombre}</Link><p className="text-xs text-suave">{p.mensajes ? n.wa_numero ?? 'sin WhatsApp' : 'sin mensajes ni IA'}{n.ultimo_mensaje_at ? ` · último mensaje ${new Date(n.ultimo_mensaje_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}` : ''}</p></td>
                  <td>{p.nombre}</td>
                  <td><span className="chip">{n.estado}</span></td>
                  <td>{p.mensajes ? `${conv} / ${p.conversaciones}` : '—'}{extra > 0 && <p className="text-xs text-primario-oscuro">Extra a cobrar: {pesos(extra)}</p>}</td>
                  <td>{p.mensajes ? `${vozMin.toFixed(1)} / ${p.minutosVoz}` : '—'}</td>
                  <td>{pesos(costo)}</td>
                  <td className="space-y-2">
                    <form action={pausar}><input type="hidden" name="negocio_id" value={n.id} /><input type="hidden" name="activo" value={String(!encendido)} /><button className="boton boton-linea py-1 text-xs">{encendido ? 'Pausar' : 'Encender'} {p.mensajes ? 'agente' : 'servicio'}</button></form>
                    <details><summary className="cursor-pointer text-xs text-suave">Ajustes</summary>
                      <form action={guardarNegocio} className="mt-2 w-64 space-y-2">
                        <input type="hidden" name="negocio_id" value={n.id} />
                        <select name="plan" defaultValue={n.plan} className="campo text-xs">{Object.entries(PLANES).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}</select>
                        <select name="sector" defaultValue={n.sector} className="campo text-xs">{SECTORES.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>
                        <input name="plantilla_seguimiento" defaultValue={n.plantilla_seguimiento ?? ''} placeholder="Plantilla de seguimiento" className="campo text-xs" />
                        <input name="plantilla_reporte" defaultValue={n.plantilla_reporte ?? ''} placeholder="Plantilla del reporte" className="campo text-xs" />
                        <input name="meta_ads_cuenta" defaultValue={n.meta_ads_cuenta ?? ''} placeholder="Cuenta publicitaria (Crece)" className="campo text-xs" />
                        <input name="meta_ads_token" type="password" placeholder="Token de lectura de pauta" className="campo text-xs" />
                        <button className="boton boton-primario py-1 text-xs">Guardar</button>
                      </form>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
