'use server';
import { revalidatePath } from 'next/cache';
import { conModulo } from '@/lib/api';
import { DEMO } from '@/lib/demo';
import { fotosDe } from '@/lib/catalogos';

const MAX_FOTOS = 6;
type P = NonNullable<Awaited<ReturnType<typeof conModulo>>>;

async function guardar(p: P, negocioId: string, productoId: string, fotos: string[]) {
  const { error } = await p.sb.from('productos').update({ foto_url: fotos[0] ?? null, fotos: fotos.slice(1) }).eq('id', productoId).eq('negocio_id', negocioId);
  revalidatePath(`/panel/${negocioId}`, 'layout');
  return error ? { error: 'No se pudo guardar la foto' } : {};
}
const leer = async (p: P, negocioId: string, productoId: string) => (await p.sb.from('productos').select('foto_url, fotos').eq('id', productoId).eq('negocio_id', negocioId).maybeSingle()).data as { foto_url: string | null; fotos: string[] | null } | null;

/** Recibe la foto ya reducida en el navegador y la guarda en la carpeta del negocio. */
export async function subirFoto(negocioId: string, productoId: string, dato: string): Promise<{ error?: string }> {
  const p = await conModulo(negocioId, 'inventario');
  if (!p) return { error: 'No tienes permiso' };
  const pr = await leer(p, negocioId, productoId);
  if (!pr) return { error: 'No encontramos el producto' };
  const fotos = fotosDe(pr);
  if (fotos.length >= MAX_FOTOS) return { error: `Máximo ${MAX_FOTOS} fotos por producto` };
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dato);
  const bytes = m && dato.length <= 700_000 ? Buffer.from(m[1], 'base64') : null;
  if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) return { error: 'Esa imagen no sirve. Prueba con otra.' };
  if (DEMO) return guardar(p, negocioId, productoId, [...fotos, dato]);
  const ruta = `${negocioId}/${crypto.randomUUID()}.jpg`, cubo = p.sb.storage.from('catalogo');
  const { error } = await cubo.upload(ruta, bytes, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) { console.error('[fotos]', error); return { error: 'No se pudo subir la foto' }; }
  return guardar(p, negocioId, productoId, [...fotos, cubo.getPublicUrl(ruta).data.publicUrl]);
}

export async function borrarFoto(negocioId: string, productoId: string, foto: string): Promise<{ error?: string }> {
  const p = await conModulo(negocioId, 'inventario');
  const pr = p && await leer(p, negocioId, productoId);
  if (!p || !pr) return { error: 'No encontramos el producto' };
  const r = await guardar(p, negocioId, productoId, fotosDe(pr).filter((x) => x !== foto));
  const ruta = foto.split('/object/public/catalogo/')[1];
  if (!r.error && !DEMO && ruta?.startsWith(`${negocioId}/`)) await p.sb.storage.from('catalogo').remove([ruta]);
  return r;
}
