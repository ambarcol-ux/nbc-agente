import type { Metadata } from 'next';
import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { bloqueo, fechasDeEvento } from '@/lib/alquiler';
import { configAlquiler } from '@/lib/alquiler-servidor';
import { modulosNegocio } from '@/lib/api';
import { entra, fotosDe, type Articulo, type Catalogo } from '@/lib/catalogos';
import { disponibles, reservasVigentes, type Existencia } from '@/lib/inventario';
import { esFecha, hoyBogota } from '@/lib/lotes';
import { todas } from '@/lib/lotes-servidor';
import { estiloMarca, marcaDeAgencia } from '@/lib/marca';
import { pesos } from '@/lib/planes';
import { admin } from '@/lib/supabase';

type Q = { p?: string; f?: string; cat?: string; t?: string; col?: string };
type Negocio = { nombre: string; plan: string; wa_numero: string | null; agencia: Parameters<typeof marcaDeAgencia>[0] };

const cargar = cache(async (token: string) => {
  if (!/^[a-z0-9]{8,40}$/i.test(token)) return null;
  const sb = admin();
  const { data } = await sb.from('catalogos').select('*, negocio:negocios(nombre, plan, wa_numero, agencia:agencias(nombre, logo_url, color_primario, color_secundario))').eq('token', token).eq('activo', true).maybeSingle();
  const c = data as unknown as (Catalogo & { negocio: Negocio }) | null;
  if (!c) return null;
  const mods = await modulosNegocio(sb, c.negocio_id, c.negocio.plan);
  return mods.has('catalogos') && mods.has('inventario') ? { sb, c, n: c.negocio, mods } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const d = await cargar((await params).token);
  return d ? { title: `${d.c.nombre} · ${d.n.nombre}`, description: d.c.descripcion ?? `Catálogo de ${d.n.nombre}` } : {};
}

// Catálogo público: solo lo que el negocio eligió, con disponibilidad para la fecha del cliente
export default async function CatalogoPublico({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Q> }) {
  const { token } = await params;
  const q = await searchParams;
  const d = await cargar(token);
  if (!d) notFound();
  const { sb, c, n, mods } = d, hoy = hoyBogota(), nid = c.negocio_id;
  const fecha = esFecha(q.f ?? '') && q.f! >= hoy ? q.f! : '';
  const cfg = mods.has('alquiler') ? await configAlquiler(sb, nid) : { dias_antes: 0, dias_lavanderia: 0 };
  const ev = fecha ? fechasDeEvento(fecha) : null, rango = ev ? bloqueo(ev.entrega, ev.devolucion, cfg) : { desde: hoy, hasta: hoy };
  const [prods, ex, res] = await Promise.all([
    todas<Articulo>((a, b) => sb.from('productos').select('id, nombre, categoria, coleccion, descripcion, modo, precio, talla, color, foto_url, fotos').eq('negocio_id', nid).eq('activo', true).eq('publico', true).order('nombre').order('id').range(a, b)),
    todas<Existencia>((a, b) => sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', nid).order('producto_id').order('sede_id').range(a, b)),
    reservasVigentes(sb, nid, hoy),
  ]);
  const enSede = new Set(ex.filter((e) => e.sede_id === c.sede_id && Number(e.cantidad) > 0).map((e) => e.producto_id));
  const base = prods.filter((p) => entra(p, c) && (!c.sede_id || p.modo === 'servicio' || enSede.has(p.id)));
  const unicos = (k: 'categoria' | 'talla' | 'color') => [...new Set(base.map((p) => p[k]).filter((x): x is string => !!x))].sort(new Intl.Collator('es', { numeric: true }).compare);
  // La venta se mira hoy; el alquiler, en la fecha del evento
  const libre = (p: Articulo) => p.modo === 'servicio' ? true : p.modo === 'alquiler' ? disponibles(p.id, c.sede_id, ex, res, rango.desde, rango.hasta) > 0 : disponibles(p.id, c.sede_id, ex, res, hoy) > 0;
  const lista = base.filter((p) => (!q.cat || p.categoria === q.cat) && (!q.t || p.talla === q.t) && (!q.col || p.color === q.col) && (!fecha || p.modo !== 'alquiler' || libre(p)));
  const hayAlquiler = base.some((p) => p.modo === 'alquiler');
  const wa = String(n.wa_numero ?? '').replace(/\D/g, ''), dia = fecha && new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const pedir = (p: Articulo) => `https://wa.me/${wa}?text=${encodeURIComponent(`Hola, me interesa: ${p.nombre}${p.talla ? `, talla ${p.talla}` : ''}${dia && p.modo === 'alquiler' ? `, para el ${dia}` : ''} (catálogo ${c.nombre})`)}`;
  const url = (x: Partial<Q>) => { const s = new URLSearchParams(Object.entries({ f: fecha, cat: q.cat, t: q.t, col: q.col, ...x }).filter((e): e is [string, string] => !!e[1])); return `/c/${token}${s.size ? `?${s}` : ''}`; };
  const estado = (p: Articulo) => p.modo === 'servicio' ? '' : libre(p) ? (p.modo === 'alquiler' && dia ? `Libre para el ${dia}` : 'Disponible') : p.modo === 'alquiler' ? (dia ? `Ocupado para el ${dia}` : 'Alquilado hoy, consulta tu fecha') : 'Agotado por ahora';
  const precio = (p: Articulo) => c.con_precios && Number(p.precio) > 0 && <p className="mt-1 font-serif text-xl">{pesos(Number(p.precio))}{p.modo === 'alquiler' && <span className="text-sm font-normal text-suave"> alquiler</span>}</p>;
  const elegido = q.p ? base.find((p) => p.id === q.p) : null;
  const marca = marcaDeAgencia(n.agencia);
  return (
    <main style={estiloMarca(marca.colores)} className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <p className="text-sm text-suave">{n.nombre}</p>
      <h1 className="text-3xl sm:text-4xl"><Link href={url({ p: undefined })}>{c.nombre}</Link></h1>
      {c.descripcion && <p className="mt-1 text-suave">{c.descripcion}</p>}
      {elegido ? (
        <article className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-3">{fotosDe(elegido).map((f, i) => <img key={f} src={f} alt={`${elegido.nombre}, foto ${i + 1}`} className="w-full rounded-2xl object-cover" />)}{!fotosDe(elegido).length && <div className="grid aspect-[3/4] place-items-center rounded-2xl bg-primario-suave font-serif text-6xl text-primario-oscuro">{elegido.nombre[0]}</div>}</div>
          <div className="h-fit md:sticky md:top-6">
            <Link href={url({ p: undefined })} className="text-sm text-suave underline">← Volver al catálogo</Link>
            <h2 className="mt-3 text-3xl">{elegido.nombre}</h2>
            <p className="mt-1 text-sm text-suave">{[elegido.coleccion, elegido.talla && `Talla ${elegido.talla}`, elegido.color].filter(Boolean).join(' · ')}</p>
            {precio(elegido)}
            <p className="mt-2 text-sm">{estado(elegido)}</p>
            {elegido.descripcion && <p className="mt-3 whitespace-pre-line">{elegido.descripcion}</p>}
            {wa && <a href={pedir(elegido)} target="_blank" rel="noopener" className="boton boton-primario mt-5 w-full">Preguntar por WhatsApp</a>}
          </div>
        </article>
      ) : (<>
        <form className="mt-5 flex flex-wrap items-end gap-3">
          {hayAlquiler && <label><span className="etiqueta">¿Para qué fecha?</span><input type="date" name="f" min={hoy} defaultValue={fecha} className="campo" /></label>}
          {([['cat', 'Categoría', unicos('categoria')], ['t', 'Talla', unicos('talla')], ['col', 'Color', unicos('color')]] as const).map(([k, t, ops]) => ops.length > 1 && <label key={k}><span className="etiqueta">{t}</span><select name={k} defaultValue={q[k] ?? ''} className="campo"><option value="">Todas las opciones</option>{ops.map((o) => <option key={o}>{o}</option>)}</select></label>)}
          <button className="boton boton-primario">Ver</button>
        </form>
        {dia && hayAlquiler && <p className="mt-3 text-sm text-suave">Solo ves lo que está libre para el {dia}. La fecha queda apartada cuando el negocio te confirma.</p>}
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{lista.map((p) => { const foto = fotosDe(p)[0]; return (
          <Link key={p.id} href={url({ p: p.id })} className="tarjeta overflow-hidden">
            {foto ? <img src={foto} alt={p.nombre} loading="lazy" className="aspect-[3/4] w-full object-cover" /> : <div className="grid aspect-[3/4] place-items-center bg-primario-suave font-serif text-4xl text-primario-oscuro">{p.nombre[0]}</div>}
            <div className="p-3"><h2 className="text-base leading-tight">{p.nombre}</h2><p className="text-xs text-suave">{[p.talla && `Talla ${p.talla}`, p.color].filter(Boolean).join(' · ')}</p>{precio(p)}<p className="mt-1 text-xs text-suave">{estado(p)}</p></div>
          </Link>); })}</div>
        {!lista.length && <p className="mt-6 text-suave">No hay artículos con esos filtros. Prueba otra fecha o talla.</p>}
      </>)}
    </main>
  );
}
