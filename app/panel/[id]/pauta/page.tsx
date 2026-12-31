import { MARCA } from '@/lib/marca';
import Link from 'next/link';
import { guardia } from '@/lib/guardia';
import { mensajeVisible } from '@/lib/errores';
import { admin } from '@/lib/supabase';
import { calcular } from '@/lib/indicadores';
import { gastoPorAnuncio, type GastoAnuncio } from '@/lib/pauta';
import { pesos, type Plan } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

// Origen por anuncio y pauta: qué anuncio trajo cada chat y cuánto cuesta cada venta
export default async function Pauta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ dias?: string }> }) {
  const { id } = await params;
  const dias = Number((await searchParams).dias ?? 30);
  const { sb, activo, negocio } = await guardia(id, 'pauta');
  if (!activo) return <SinModulo negocioId={id} modulo="pauta" />;
  const hasta = new Date(), desde = new Date(hasta.getTime() - dias * 864e5);
  const { data: n } = await admin().from('negocios').select('meta_ads_cuenta, meta_ads_token').eq('id', id).single();
  let gasto: GastoAnuncio[] = [], error = '';
  if (n?.meta_ads_cuenta && n.meta_ads_token) gasto = await gastoPorAnuncio(n.meta_ads_cuenta, n.meta_ads_token, desde.toISOString().slice(0, 10), hasta.toISOString().slice(0, 10)).catch((e) => { console.error('[pauta]', id, (e as Error).message); error = mensajeVisible(e, 'Meta no entregó el gasto de tus anuncios.'); return []; });
  const [ind, { data: contactos }] = await Promise.all([
    calcular(sb, id, negocio!.plan as Plan, desde, hasta, gasto),
    sb.from('contactos').select('id, nombre, canal, anuncio_id, anuncio_titulo, etapa, valor_venta, created_at').eq('negocio_id', id).not('anuncio_id', 'is', null).gte('created_at', desde.toISOString()).order('created_at', { ascending: false }).limit(300),
  ]);
  const porAnuncio = new Map<string, { titulo: string; chats: number; ventas: number; valor: number; gasto: number }>();
  for (const c of contactos ?? []) {
    const k = c.anuncio_id as string, x = porAnuncio.get(k) ?? { titulo: c.anuncio_titulo ?? k, chats: 0, ventas: 0, valor: 0, gasto: gasto.find((g) => g.anuncio_id === k)?.gasto ?? 0 };
    x.chats++; if (c.etapa === 'ganado') { x.ventas++; x.valor += Number(c.valor_venta ?? 0); }
    porAnuncio.set(k, x);
  }
  for (const g of gasto) if (!porAnuncio.has(g.anuncio_id)) porAnuncio.set(g.anuncio_id, { titulo: g.anuncio, chats: 0, ventas: 0, valor: 0, gasto: g.gasto });
  const filas = [...porAnuncio.entries()].sort((a, b) => b[1].ventas - a[1].ventas || b[1].chats - a[1].chats);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-3xl">Origen por anuncio y pauta</h1><p className="text-sm text-suave">Cada chat que llega de un anuncio de Meta queda marcado con el anuncio que lo trajo.</p></div>
        <div className="flex rounded-xl border border-borde bg-tarjeta p-1 text-sm">{[7, 15, 30, 90].map((d) => <Link key={d} href={`?dias=${d}`} className={`rounded-lg px-3 py-1.5 ${d === dias ? 'bg-primario text-white' : 'text-suave'}`}>{d} días</Link>)}</div>
      </div>
      {!n?.meta_ads_cuenta && <p className="tarjeta p-4 text-sm">Para ver el gasto y el costo por venta, el equipo de {MARCA.corto} conecta tu cuenta publicitaria de Meta (solo lectura).</p>}
      {error && <p className="tarjeta p-4 text-sm text-red-500">No se pudo leer la pauta: {error}</p>}
      <div className="grid gap-4 sm:grid-cols-4">{['costo_interesado', 'costo_venta', 'roas', 'mejor_anuncio'].map((k) => ind[k] && <div key={k} className="tarjeta p-5"><p className="etiqueta">{ind[k].nombre}</p><p className="font-serif text-2xl">{ind[k].valor}</p></div>)}</div>
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[720px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Anuncio</th><th>Gasto</th><th>Chats</th><th>Costo por chat</th><th>Ventas</th><th>Vendido</th><th>Costo por venta</th><th>Retorno</th></tr></thead>
          <tbody>{filas.map(([k, x]) => <tr key={k} className="border-t border-borde"><td className="py-2">{x.titulo}</td><td>{x.gasto ? pesos(x.gasto) : '—'}</td><td>{x.chats}</td><td>{x.gasto && x.chats ? pesos(x.gasto / x.chats) : '—'}</td><td>{x.ventas}</td><td>{pesos(x.valor)}</td><td>{x.gasto && x.ventas ? pesos(x.gasto / x.ventas) : '—'}</td><td>{x.gasto ? `${(x.valor / x.gasto).toFixed(1)} x` : '—'}</td></tr>)}</tbody></table>
        {!filas.length && <p className="text-sm text-suave">Aún no hay chats que vengan de anuncios en este periodo.</p>}
      </section>
    </div>
  );
}
