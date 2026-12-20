import { notFound } from 'next/navigation';
import { admin } from '@/lib/supabase';
import { modulosNegocio } from '@/lib/api';
import { disponibles, type Existencia, type Reserva } from '@/lib/inventario';
import { pesos } from '@/lib/planes';

const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

// Catálogo público del negocio (módulo de inventario): lo que hay hoy, con precio y botón a WhatsApp
export default async function Catalogo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string }> }) {
  const { id } = await params;
  const { c } = await searchParams;
  const sb = admin();
  const { data: n } = await sb.from('negocios').select('id, nombre, plan, wa_numero, agencia:agencias(color_primario)').eq('id', id).maybeSingle();
  if (!n || !(await modulosNegocio(sb, id, n.plan)).has('inventario')) notFound();
  const [{ data: prods }, { data: ex }, { data: res }] = await Promise.all([
    sb.from('productos').select('id, nombre, categoria, descripcion, modo, precio, foto_url').eq('negocio_id', id).eq('activo', true).eq('publico', true).order('nombre'),
    sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', id),
    sb.from('reservas_articulo').select('producto_id, sede_id, desde, hasta, cantidad, estado').eq('negocio_id', id).gte('hasta', hoy()),
  ]);
  const categorias = [...new Set((prods ?? []).map((p) => p.categoria).filter(Boolean))] as string[];
  const lista = (prods ?? []).filter((p) => !c || p.categoria === c);
  const wa = String(n.wa_numero ?? '').replace(/\D/g, '');
  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <h1 className="text-4xl">{n.nombre}</h1>
      <p className="mt-1 text-suave">Catálogo al día. Escríbenos por WhatsApp para pedir o apartar.</p>
      {!!categorias.length && <nav className="mt-5 flex flex-wrap gap-2 text-sm"><a href="?" className={`chip ${!c ? 'bg-primario text-white' : ''}`}>Todo</a>{categorias.map((x) => <a key={x} href={`?c=${encodeURIComponent(x)}`} className={`chip ${c === x ? 'bg-primario text-white' : ''}`}>{x}</a>)}</nav>}
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((p) => {
          const libres = p.modo === 'servicio' ? null : disponibles(p.id, null, (ex ?? []) as Existencia[], (res ?? []) as Reserva[], hoy());
          return (
            <article key={p.id} className="tarjeta overflow-hidden">
              {p.foto_url ? <img src={p.foto_url} alt={p.nombre} className="aspect-[4/3] w-full object-cover" /> : <div className="grid aspect-[4/3] place-items-center bg-primario-suave font-serif text-3xl text-primario-oscuro">{p.nombre[0]}</div>}
              <div className="p-4">
                <h2 className="text-xl">{p.nombre}</h2>
                {p.descripcion && <p className="mt-1 text-sm text-suave">{p.descripcion}</p>}
                <p className="mt-2 font-serif text-2xl">{pesos(Number(p.precio))}{p.modo === 'alquiler' && <span className="text-sm text-suave"> por alquiler</span>}</p>
                <p className={`text-xs ${libres === 0 ? 'text-red-500' : 'text-suave'}`}>{libres === null ? '' : libres > 0 ? 'Disponible' : 'Agotado por ahora'}</p>
                {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hola, me interesa: ${p.nombre}`)}`} target="_blank" className="boton boton-primario mt-3 inline-block text-sm">Pedir por WhatsApp</a>}
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
