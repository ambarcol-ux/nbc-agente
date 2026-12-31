import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { conModulo } from '@/lib/api';
import { guardia } from '@/lib/guardia';
import { admin } from '@/lib/supabase';
import { generarPieza, TIPOS_PIEZA } from '@/lib/marketing';
import { gastoPorAnuncio } from '@/lib/pauta';
import { DEMO } from '@/lib/demo';
import { headers } from 'next/headers';
import { puedeUsar } from '@/lib/limites';
import { claudeDe, problemaDeClave } from '@/lib/claude';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const TRM = Number(process.env.COSTO_TRM ?? 4000);

async function crear(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'marketing');
  if (!p) return;
  const tipo = String(f.get('tipo')), tema = String(f.get('tema') || '').slice(0, 500);
  if (DEMO) { // en la demo no se llama a la IA
    await p.sb.from('piezas_marketing').insert({ negocio_id: negocioId, tipo, tema: tema || TIPOS_PIEZA[tipo]?.nombre, contenido: `(Demo) Aquí aparece ${TIPOS_PIEZA[tipo]?.nombre.toLowerCase()} sobre "${tema}", escrita con el tono y los datos de tu negocio.`, costo_usd: 0.01 });
    revalidatePath(`/panel/${negocioId}/marketing`); return;
  }
  if (!(await puedeUsar(await headers(), p.uid, 'ia_pesada'))) throw new Error('Límite de uso de la IA');
  let anuncios: string | undefined;
  if (tipo === 'informe_anuncios') {
    const { data: n } = await admin().from('negocios').select('meta_ads_cuenta, meta_ads_token').eq('id', negocioId).single();
    const { data: c } = await p.sb.from('contactos').select('anuncio_id, anuncio_titulo, etapa').eq('negocio_id', negocioId).not('anuncio_id', 'is', null);
    const hasta = new Date().toISOString().slice(0, 10), desde = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const gasto = n?.meta_ads_cuenta && n.meta_ads_token ? await gastoPorAnuncio(n.meta_ads_cuenta, n.meta_ads_token, desde, hasta).catch(() => []) : [];
    const ids = new Set([...gasto.map((g) => g.anuncio_id), ...(c ?? []).map((x) => x.anuncio_id as string)]);
    anuncios = [...ids].map((aid) => { const g = gasto.find((x) => x.anuncio_id === aid); const cs = (c ?? []).filter((x) => x.anuncio_id === aid);
      return `- ${g?.anuncio ?? cs[0]?.anuncio_titulo ?? aid}: gasto ${g ? pesos(g.gasto) : 'sin dato'}, ${cs.length} chats, ${cs.filter((x) => x.etapa === 'ganado').length} ventas`; }).join('\n') || 'Sin anuncios en los últimos 30 días.';
  }
  try { await generarPieza(await claudeDe(admin(), negocioId), p.sb, negocioId, tipo, tema, anuncios); }
  catch (e) { if (problemaDeClave(e)) redirect(`/panel/${negocioId}/ia`); throw e; }
  revalidatePath(`/panel/${negocioId}/marketing`);
}

// Contenido para redes, correos, promociones e informe de anuncios
export default async function Marketing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, activo } = await guardia(id, 'marketing');
  if (!activo) return <SinModulo negocioId={id} modulo="marketing" />;
  const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
  const { data: piezas } = await sb.from('piezas_marketing').select('*').eq('negocio_id', id).order('created_at', { ascending: false }).limit(40);
  const delMes = (piezas ?? []).filter((x) => new Date(x.created_at) >= inicio);
  const costoMes = Math.round(delMes.reduce((s, x) => s + Number(x.costo_usd), 0) * TRM);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Marketing con IA</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="tarjeta p-5"><p className="etiqueta">Piezas este mes</p><p className="font-serif text-3xl">{delMes.length}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Consumo de IA del mes (lo paga tu cuenta de Anthropic)</p><p className="font-serif text-3xl">{pesos(costoMes)}</p><p className="text-xs text-suave">Cada pieza cuesta normalmente entre $50 y $300.</p></div>
      </div>
      <form action={crear.bind(null, id)} className="tarjeta grid content-start gap-3 p-5 sm:grid-cols-4">
        <label><span className="etiqueta">Qué necesitas</span><select name="tipo" className="campo">{Object.entries(TIPOS_PIEZA).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}</select></label>
        <label className="sm:col-span-2"><span className="etiqueta">Tema u objetivo</span><input name="tema" className="campo" placeholder="Temporada de grados: alquiler de vestidos con arreglo incluido" /></label>
        <div className="flex items-end"><button className="boton boton-primario">Crear con IA</button></div>
      </form>
      <div className="grid gap-4 lg:grid-cols-2">{(piezas ?? []).map((x) => (
        <article key={x.id} className="tarjeta p-5"><div className="flex items-center gap-2"><span className="chip">{TIPOS_PIEZA[x.tipo]?.nombre ?? x.tipo}</span><span className="text-xs text-suave">{new Date(x.created_at).toLocaleDateString('es-CO')}</span></div>
          <h2 className="mt-2 text-lg">{x.tema}</h2><p className="mt-2 whitespace-pre-line text-sm">{x.contenido}</p></article>))}</div>
    </div>
  );
}
