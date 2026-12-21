import { notFound } from 'next/navigation';
import { admin } from '@/lib/supabase';
import { modulosNegocio } from '@/lib/api';
import { normalizar } from '@/lib/aliados';
import { cargarLotes, type Proyecto } from '@/lib/lotes-servidor';
import Vitrina from '@/components/Vitrina';
import Imprimir from '@/components/Imprimir';

// Página pública de ventas: plano al día, ficha de cada lote y simulador. Con ?ref=CODIGO el cliente queda a nombre del vendedor.
export default async function LotesPublico({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string; l?: string; ref?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = admin();
  const { data: n } = await sb.from('negocios').select('id, nombre, plan, wa_numero').eq('id', id).maybeSingle();
  if (!n) notFound();
  const modulos = await modulosNegocio(sb, id, n.plan);
  if (!modulos.has('lotes')) notFound();
  const { data: ps } = await sb.from('proyectos_lotes').select('*').eq('negocio_id', id).eq('publico', true).order('nombre');
  const proyectos = (ps ?? []) as Proyecto[];
  const todos = (await cargarLotes(sb, id)).filter((l) => l.publico);
  const pr = proyectos.find((x) => x.id === q.p) ?? proyectos.find((x) => x.id === todos.find((l) => l.id === q.l)?.proyecto_id) ?? proyectos[0];
  const ref = normalizar(q.ref ?? '').slice(0, 20);
  const { data: a } = ref && modulos.has('aliados') ? await sb.from('aliados').select('nombre, codigo').eq('negocio_id', id).eq('codigo', ref).eq('activo', true).maybeSingle() : { data: null };
  const enlace = (p: string) => `?${new URLSearchParams({ p, ...(a ? { ref: a.codigo } : {}) })}`;
  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <div className="flex flex-wrap items-start gap-3"><div className="mr-auto"><p className="text-sm text-suave">{n.nombre}</p><h1 className="text-4xl">{pr?.nombre ?? 'Nuestros lotes'}</h1></div><Imprimir texto="Guardar ficha en PDF" /></div>
      {pr?.ubicacion && <p className="mt-1 text-suave">{pr.ubicacion}</p>}
      {pr?.descripcion && <p className="mt-2 max-w-3xl">{pr.descripcion}</p>}
      {a && <p className="mt-2 text-sm">Te atiende <b>{a.nombre}</b>.</p>}
      {proyectos.length > 1 && <nav className="no-print mt-5 flex flex-wrap gap-2 text-sm">{proyectos.map((x) => <a key={x.id} href={enlace(x.id)} className={`chip ${x.id === pr?.id ? 'bg-primario text-white' : ''}`}>{x.nombre}</a>)}</nav>}
      <div className="mt-6">{pr ? <Vitrina key={pr.id} codigo={a?.codigo ?? null} wa={String(n.wa_numero ?? '').replace(/\D/g, '')} inicial={q.l ?? null}
        proyecto={{ nombre: pr.nombre, plano: pr.plano, separacion: Number(pr.separacion), inicial_pct: Number(pr.inicial_pct), cuotas_max: pr.cuotas_max, interes_mensual_pct: Number(pr.interes_mensual_pct) }}
        lotes={todos.filter((l) => l.proyecto_id === pr.id).map((l) => ({ id: l.id, manzana: l.manzana, etiqueta: l.etiqueta, estado: l.estado, poligono: l.poligono, area: l.area, precio: l.estado === 'disponible' ? l.precio : null, foto: l.foto, descripcion: l.descripcion }))} />
        : <p className="tarjeta p-5 text-suave">Muy pronto publicaremos los lotes disponibles.</p>}</div>
    </main>
  );
}
