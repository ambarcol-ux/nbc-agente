import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { enlaceCatalogo, entra, type Articulo, type Catalogo } from '@/lib/catalogos';
import { guardia, sedesDe } from '@/lib/guardia';
import { conMensajes } from '@/lib/planes';
import { todas } from '@/lib/lotes-servidor';
import BotonConfirmar from '@/components/BotonConfirmar';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/catalogos`;

async function guardar(nid: string, f: FormData) {
  'use server';
  const p = await conModulo(nid, 'catalogos');
  if (!p) return;
  const t = (k: string, max: number) => String(f.get(k) || '').trim().slice(0, max) || null;
  const id = t('id', 40), sede = t('sede_id', 40), modo = t('modo', 10), nombre = t('nombre', 80);
  const lista = (k: string) => [...new Set(f.getAll(k).map((x) => String(x).slice(0, 100)).filter(Boolean))].slice(0, 100);
  let error = nombre ? '' : 'Escribe el nombre del catálogo';
  if (!error && sede && !(await p.sb.from('sedes').select('id').eq('id', sede).eq('negocio_id', nid).maybeSingle()).data) error = 'Elige una sede tuya';
  if (!error) {
    const fila = { nombre, descripcion: t('descripcion', 300), categorias: lista('categorias'), colecciones: lista('colecciones'), modo: ['venta', 'alquiler', 'servicio'].includes(modo ?? '') ? modo : null, sede_id: sede, con_precios: f.get('con_precios') === 'on', activo: f.get('activo') === 'on' };
    const r = id ? await p.sb.from('catalogos').update(fila).eq('id', id).eq('negocio_id', nid) : await p.sb.from('catalogos').insert({ ...fila, negocio_id: nid, token: crypto.randomUUID().replace(/-/g, '').slice(0, 12) });
    if (r.error) { console.error('[catalogos]', r.error); error = 'No se pudo guardar el catálogo'; }
  }
  revalidatePath(ruta(nid));
  redirect(`${ruta(nid)}${error ? `?error=${encodeURIComponent(error)}` : ''}`);
}

async function borrar(nid: string, id: string) {
  'use server';
  const p = await conModulo(nid, 'catalogos');
  if (!p) return;
  await p.sb.from('catalogos').delete().eq('id', id).eq('negocio_id', nid);
  revalidatePath(ruta(nid));
}

// Varios catálogos públicos, cada uno con su enlace para compartir
export default async function Catalogos({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const { sb, activo, modulos, negocio } = await guardia(id, 'catalogos');
  if (!activo) return <SinModulo negocioId={id} modulo="catalogos" />;
  const [{ data }, prods, sedes] = await Promise.all([
    sb.from('catalogos').select('*').eq('negocio_id', id).order('nombre'),
    todas<Pick<Articulo, 'id' | 'categoria' | 'coleccion' | 'modo' | 'foto_url'>>((a, b) => sb.from('productos').select('id, categoria, coleccion, modo, foto_url').eq('negocio_id', id).eq('activo', true).eq('publico', true).order('id').range(a, b)),
    sedesDe(sb, id),
  ]);
  const unicos = (k: 'categoria' | 'coleccion') => [...new Set(prods.map((p) => p[k]).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'es'));
  const categorias = unicos('categoria'), colecciones = unicos('coleccion'), lista = (data ?? []) as Catalogo[];
  const casillas = (nombre: string, titulo: string, opciones: string[], marcadas: string[]) => {
    // Lo elegido que ya no existe se sigue mostrando, para poder quitarlo
    const todasOp = [...new Set([...opciones, ...marcadas])];
    return !!todasOp.length && <fieldset><legend className="etiqueta">{titulo} (sin marcar = todas)</legend><div className="mt-1 flex flex-wrap gap-2 text-sm">{todasOp.map((o) => <label key={o} className="flex items-center gap-1.5 rounded-lg border border-borde px-2 py-1"><input type="checkbox" name={nombre} value={o} defaultChecked={marcadas.includes(o)} />{o}</label>)}</div></fieldset>;
  };
  const campos = (c?: Catalogo) => (
    <form action={guardar.bind(null, id)} className="mt-3 grid gap-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label><span className="etiqueta">Nombre</span><input name="nombre" required maxLength={80} defaultValue={c?.nombre} placeholder="Vestidos de 15 años" className="campo" /></label>
      <label><span className="etiqueta">Texto corto</span><input name="descripcion" maxLength={300} defaultValue={c?.descripcion ?? ''} placeholder="Colección 2027, tallas 4 a 16" className="campo" /></label>
      {casillas('categorias', 'Categorías', categorias, c?.categorias ?? [])}
      {casillas('colecciones', 'Colecciones', colecciones, c?.colecciones ?? [])}
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="etiqueta">Muestra</span><select name="modo" defaultValue={c?.modo ?? ''} className="campo"><option value="">Todo</option><option value="venta">Solo venta</option><option value="alquiler">Solo alquiler</option><option value="servicio">Solo servicios</option></select></label>
        <label><span className="etiqueta">Sede</span><select name="sede_id" defaultValue={c?.sede_id ?? ''} className="campo"><option value="">Todas</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
      </div>
      <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="con_precios" defaultChecked={c?.con_precios ?? true} />Mostrar precios</label><label className="flex items-center gap-2"><input type="checkbox" name="activo" defaultChecked={c?.activo ?? true} />Publicado</label></div>
      <button className="boton boton-primario justify-self-start text-sm">{c ? 'Guardar' : 'Crear catálogo'}</button>
    </form>);
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl">Catálogos</h1><p className="text-sm text-suave">Cada catálogo muestra una parte de tu inventario con su propio enlace.{conMensajes(negocio?.plan ?? 'responde') && ' La IA también puede compartirlos.'} Las fotos, tallas y colecciones se cargan en <Link href={`/panel/${id}/inventario`} className="underline">Inventario</Link>.</p></div>
      {error && <p role="alert" className="tarjeta p-3 text-sm text-red-500">{error}</p>}
      {!modulos.has('inventario') && <p className="tarjeta p-3 text-sm">Este módulo necesita <b>Inventario</b> activo. <Link href={`/panel/${id}/modulos`} className="underline">Ver módulos</Link></p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          {lista.map((c) => { const suyos = prods.filter((p) => entra(p, c)), sinFoto = suyos.filter((p) => !p.foto_url).length, enlace = enlaceCatalogo(c.token); return (
            <article key={c.id} className="tarjeta p-5">
              <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-xl">{c.nombre}</h2>{!c.activo && <span className="chip">sin publicar</span>}{!c.con_precios && <span className="chip">sin precios</span>}{c.sede_id && <span className="chip">{sedes.find((s) => s.id === c.sede_id)?.nombre}</span>}</div>
              <p className="mt-1 text-sm text-suave">{suyos.length} {suyos.length === 1 ? 'artículo' : 'artículos'}{sinFoto ? `, ${sinFoto} sin foto` : ''}{c.descripcion ? ` · ${c.descripcion}` : ''}</p>
              <p className="mt-2 break-all text-xs">{enlace}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">{c.activo && <><Link href={`/c/${c.token}`} target="_blank" className="boton boton-linea text-sm">Ver</Link><a target="_blank" href={`https://wa.me/?text=${encodeURIComponent(`${c.nombre}: ${enlace}`)}`} className="boton boton-primario text-sm">Compartir por WhatsApp</a></>}
                <form action={borrar.bind(null, id, c.id)}><BotonConfirmar pregunta="¿Borrar este catálogo? El enlace deja de funcionar. Los productos no se borran." className="text-xs text-suave underline">Borrar</BotonConfirmar></form></div>
              <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Editar</summary>{campos(c)}</details>
            </article>); })}
          {!lista.length && <p className="tarjeta p-5 text-sm text-suave">Aún no tienes catálogos. Crea el primero al lado.</p>}
        </div>
        <section className="tarjeta h-fit p-5"><h2 className="text-xl">Catálogo nuevo</h2>{campos()}</section>
      </div>
    </div>
  );
}
