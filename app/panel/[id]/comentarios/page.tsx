import { exigeMensajes } from '@/lib/guardia';
import Link from 'next/link';
import AccionesComentario from '@/components/Comentario';
import Icono from '@/components/Icono';
import { permiso } from '@/lib/api';
import { DEMO } from '@/lib/demo';
import { comentarios, errorInstagram, permitePrivado, publicaciones, type Comentario, type Publicacion } from '@/lib/instagram';
import { admin } from '@/lib/supabase';

type Datos = { conectado: boolean; usuario: string; lista: Publicacion[]; actual?: Publicacion; comentarios: Comentario[]; error?: string };

async function traer(id: string, p?: string): Promise<Datos> {
  const d: Datos = { conectado: false, usuario: '', lista: [], comentarios: [] };
  if (!(await permiso(id))) return d;
  const sb = admin();
  const { data: n, error } = await sb.from('negocios').select('ig_id, page_token').eq('id', id).single();
  if (error) return { ...d, conectado: true, error: 'No se pudo leer la conexión de Instagram. Recarga la página.' };
  if (!n.ig_id || !n.page_token) return d;
  d.conectado = true;
  try {
    if (DEMO) { d.usuario = 'lafogata.villavo'; d.lista = ((await sb.from('publicaciones_demo').select('*').eq('negocio_id', id)).data ?? []) as unknown as Publicacion[]; }
    else Object.assign(d, await publicaciones(n.ig_id, n.page_token));
    // Solo se abre una publicación de esta cuenta; sin elegir, la más reciente con comentarios
    d.actual = d.lista.find((x) => x.id === p) ?? d.lista.find((x) => x.comments_count) ?? d.lista[0];
    if (d.actual) d.comentarios = DEMO ? ((await sb.from('comentarios_demo').select('*').eq('media_id', d.actual.id)).data ?? []) as unknown as Comentario[] : await comentarios(d.actual.id, n.page_token);
  } catch (e) { console.error('[comentarios]', id, (e as Error).message); d.error = errorInstagram(e); }
  return d;
}

const fecha = (f: string) => new Date(f).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// Comentarios de Instagram: se leen de Meta cada vez que se abre la página
export default async function Comentarios({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const d = await traer(id, (await searchParams).p);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Comentarios de Instagram</h1>
        {d.conectado && <a href="" className="boton boton-linea text-sm">Actualizar</a>}
      </div>
      <p className="max-w-3xl text-sm text-suave">Lee los comentarios de tus publicaciones{d.usuario && <> en <b>@{d.usuario}</b></>}, respóndelos en público o escríbele en privado a quien comentó. Meta permite un solo mensaje privado por comentario, hasta 7 días después.</p>
      {!d.conectado ? (
        <div className="tarjeta max-w-2xl space-y-3 p-6"><p>Conecta primero la cuenta de Instagram de la empresa.</p><Link href={`/panel/${id}/integraciones`} className="boton boton-primario">Conectar Instagram</Link></div>
      ) : (
        <>
          {d.error && <p role="alert" className="tarjeta p-4 text-sm text-caliente">{d.error}</p>}
          {!d.error && !d.lista.length && <p className="tarjeta p-6 text-sm text-suave">Esta cuenta todavía no tiene publicaciones.</p>}
          {d.lista.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
              <ul className="tarjeta max-h-80 overflow-y-auto lg:max-h-[calc(100vh-18rem)]">
                {d.lista.map((x) => (
                  <li key={x.id}>
                    <Link href={`?p=${x.id}`} className={`flex items-center gap-3 border-l-2 p-3 hover:bg-fondo ${x.id === d.actual?.id ? 'border-primario bg-primario-suave/50' : 'border-transparent'}`}>
                      <Miniatura p={x} className="h-14 w-14" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{x.caption || 'Sin texto'}</span><span className="text-xs text-suave">{x.comments_count ?? 0} {x.comments_count === 1 ? 'comentario' : 'comentarios'} · {fecha(x.timestamp)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
              {d.actual && (
                <section className="tarjeta min-w-0 p-6">
                  <div className="mb-4 flex gap-4 border-b border-borde pb-4">
                    <Miniatura p={d.actual} className="h-24 w-24" />
                    <div className="min-w-0"><p className="line-clamp-3 text-sm whitespace-pre-line">{d.actual.caption || 'Sin texto'}</p>{d.actual.permalink && <a href={d.actual.permalink} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm underline">Ver en Instagram</a>}</div>
                  </div>
                  {!d.comentarios.length && !d.error && <p className="text-sm text-suave">Esta publicación no tiene comentarios para mostrar.</p>}
                  <ul className="divide-y divide-borde">
                    {d.comentarios.map((c) => {
                      const propio = !!d.usuario && c.username === d.usuario;
                      return (
                        <li key={c.id} className="py-4 first:pt-0">
                          <Linea c={c} />
                          {!propio && <AccionesComentario negocioId={id} id={c.id} usuario={c.username} oculto={!!c.hidden} privado={permitePrivado(c.timestamp)} />}
                          {!!c.replies?.data.length && <ul className="mt-3 space-y-3 border-l-2 border-borde pl-4">{c.replies.data.map((r) => <li key={r.id}><Linea c={r} /></li>)}</ul>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Linea({ c }: { c: Comentario }) {
  return (
    <div className={c.hidden ? 'opacity-60' : ''}>
      <p className="text-xs text-suave"><span className="text-sm font-semibold text-texto">{c.username ? `@${c.username}` : 'Usuario de Instagram'}</span> · {fecha(c.timestamp)}{c.hidden && <span className="chip ml-2">Oculto</span>}</p>
      <p className="mt-0.5 text-sm break-words whitespace-pre-line">{c.text}</p>
    </div>
  );
}
function Miniatura({ p, className }: { p: Publicacion; className: string }) {
  const src = p.thumbnail_url ?? (p.media_type === 'VIDEO' ? undefined : p.media_url);
  return src ? <img src={src} alt="" className={`shrink-0 rounded-lg object-cover ${className}`} /> : <span className={`grid shrink-0 place-items-center rounded-lg bg-fondo text-suave ${className}`}><Icono n="comentarios" /></span>;
}
