import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { permiso } from '@/lib/api';
import { admin, usuario } from '@/lib/supabase';
import { destinatarios, enviarCampana, respuestasCampana, type Filtro } from '@/lib/campanas';

const ETAPAS = ['conversando', 'interesado', 'negociando', 'ganado', 'perdido'];
const TEMPS = ['caliente', 'tibio', 'frio'];

async function crear(negocioId: string, f: FormData) {
  'use server';
  const p = await permiso(negocioId);
  if (!p || p.negocio.plan === 'responde') return;
  const filtro: Filtro = { etapas: f.getAll('etapas').map(String), temperaturas: f.getAll('temperaturas').map(String), dias_sin_hablar: Number(f.get('dias')) || undefined };
  await p.sb.from('campanas').insert({ negocio_id: negocioId, nombre: String(f.get('nombre') || 'Campaña'), plantilla: String(f.get('plantilla') || ''), filtro });
  revalidatePath(`/panel/${negocioId}/campanas`);
}

async function enviar(negocioId: string, campanaId: string) {
  'use server';
  const p = await permiso(negocioId);
  if (!p || p.negocio.plan === 'responde') return;
  const { data: c } = await p.sb.from('campanas').select('id').eq('id', campanaId).eq('negocio_id', negocioId).maybeSingle();
  if (c) after(() => enviarCampana(admin(), c.id).then(() => undefined)); // se envía en segundo plano
  revalidatePath(`/panel/${negocioId}/campanas`);
}

export default async function Campanas({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('plan').eq('id', id).single();
  if (n?.plan === 'responde') return <div className="tarjeta max-w-2xl p-6"><h1 className="text-3xl">Remarketing</h1><p className="mt-3 text-suave">El remarketing por etapa viene en los planes Vende y Crece.</p></div>;
  const { data: campanas } = await sb.from('campanas').select('*').eq('negocio_id', id).order('created_at', { ascending: false });
  const filas = await Promise.all((campanas ?? []).map(async (c) => ({
    ...c, alcance: c.enviada_at ? c.enviados : (await destinatarios(sb, id, c.filtro as Filtro)).count ?? 0,
    respondieron: c.enviada_at ? await respuestasCampana(sb, c.id, c.enviada_at) : 0,
  })));
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Remarketing por etapa</h1>
      <p className="text-sm text-suave">Envía una plantilla aprobada por Meta a los clientes de una etapa o temperatura. Solo la reciben quienes autorizaron mensajes comerciales (Ley 1581) y cualquiera puede darse de baja.</p>
      <form action={crear.bind(null, id)} className="tarjeta grid gap-3 p-6 sm:grid-cols-2">
        <label><span className="etiqueta">Nombre</span><input name="nombre" required className="campo" placeholder="Recuperar interesados de noviembre" /></label>
        <label><span className="etiqueta">Plantilla aprobada en Meta (nombre exacto)</span><input name="plantilla" required className="campo" placeholder="promo_regreso" /></label>
        <fieldset className="text-sm"><legend className="etiqueta">Etapas</legend><div className="flex flex-wrap gap-3">{ETAPAS.map((e) => <label key={e} className="flex gap-1"><input type="checkbox" name="etapas" value={e} />{e}</label>)}</div></fieldset>
        <fieldset className="text-sm"><legend className="etiqueta">Temperatura</legend><div className="flex flex-wrap gap-3">{TEMPS.map((e) => <label key={e} className="flex gap-1"><input type="checkbox" name="temperaturas" value={e} />{e}</label>)}</div></fieldset>
        <label><span className="etiqueta">Sin hablar hace al menos (días)</span><input name="dias" type="number" min={0} className="campo" /></label>
        <div className="flex items-end"><button className="boton boton-primario">Crear campaña</button></div>
      </form>
      <table className="w-full text-sm">
        <thead className="text-left text-suave"><tr><th className="py-2">Campaña</th><th>Plantilla</th><th>Alcance</th><th>Respondieron</th><th></th></tr></thead>
        <tbody>{filas.map((c) => (
          <tr key={c.id} className="border-t border-borde">
            <td className="py-2">{c.nombre}</td><td>{c.plantilla}</td><td>{c.alcance}</td>
            <td>{c.enviada_at ? `${c.respondieron} (${c.enviados ? Math.round((c.respondieron / c.enviados) * 100) : 0} %)` : '—'}</td>
            <td>{c.enviada_at ? <span className="text-suave">Enviada {new Date(c.enviada_at).toLocaleDateString('es-CO')}</span>
              : <form action={enviar.bind(null, id, c.id)}><button className="boton boton-linea text-xs">Enviar a {c.alcance}</button></form>}</td>
          </tr>))}</tbody>
      </table>
    </div>
  );
}
