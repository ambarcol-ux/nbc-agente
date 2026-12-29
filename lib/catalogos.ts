// Catálogos públicos: cada uno muestra una parte del inventario con su propio enlace.
import type { SupabaseClient } from '@supabase/supabase-js';

export type Catalogo = { id: string; negocio_id: string; token: string; nombre: string; descripcion: string | null; categorias: string[]; colecciones: string[]; modo: string | null; sede_id: string | null; con_precios: boolean; activo: boolean };
export type Articulo = { id: string; nombre: string; categoria: string | null; coleccion: string | null; descripcion: string | null; modo: string; precio: number | string; talla: string | null; color: string | null; foto_url: string | null; fotos: string[] | null };

/** Si el artículo entra en el catálogo. Una lista vacía significa "todas". */
export const entra = (p: Pick<Articulo, 'categoria' | 'coleccion' | 'modo'>, c: Pick<Catalogo, 'categorias' | 'colecciones' | 'modo'>) =>
  (!c.categorias.length || c.categorias.includes(p.categoria ?? '')) && (!c.colecciones.length || c.colecciones.includes(p.coleccion ?? '')) && (!c.modo || p.modo === c.modo);

export const fotosDe = (p: { foto_url: string | null; fotos: string[] | null }) => [...new Set([p.foto_url, ...(p.fotos ?? [])].filter((x): x is string => !!x))];
export const enlaceCatalogo = (token: string) => `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/c/${token}`;

/** Enlaces que la IA puede compartir. */
export async function textoCatalogos(sb: SupabaseClient, negocioId: string) {
  const { data } = await sb.from('catalogos').select('nombre, descripcion, token').eq('negocio_id', negocioId).eq('activo', true).order('nombre').limit(20);
  return (data ?? []).map((c) => `- ${c.nombre}${c.descripcion ? ` (${c.descripcion.slice(0, 120)})` : ''}: ${enlaceCatalogo(c.token)}`).join('\n');
}
