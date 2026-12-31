import { z } from 'zod';
import { json, permiso } from '@/lib/api';
import { leerCatalogo } from '@/lib/agente';
import { claudeDe, problemaDeClave } from '@/lib/claude';
import { admin } from '@/lib/supabase';
import { frenar } from '@/lib/limites';
import { bajarTextoPublico } from '@/lib/red';

export const maxDuration = 300;

const Texto = (max: number) => z.string().trim().max(max).default('');
const Campos = z.object({ negocio_id: z.string().uuid(), archivo: z.instanceof(File).optional(), url: Texto(2000), texto: Texto(200_000), titulo: Texto(300) });

// Sube a la base de conocimiento un PDF, una foto, un enlace web o un texto. Lo lee y propone preguntas y respuestas.
export async function POST(req: Request) {
  const f = await req.formData().catch(() => null);
  const b = Campos.safeParse(f && Object.fromEntries(f));
  if (!f || !b.success) return json({ error: 'Revisa el archivo, el enlace o el texto.' }, 400);
  const negocioId = b.data.negocio_id;
  const p = await permiso(negocioId);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const alto = await frenar(req, p.uid, 'ia_pesada');
  if (alto) return alto;
  // Sin la clave de la empresa no se puede leer: se avisa antes de subir nada
  let claude: Awaited<ReturnType<typeof claudeDe>>;
  try { claude = await claudeDe(admin(), p.negocio.id); } catch (e) { return json({ error: problemaDeClave(e) ?? 'La IA no está disponible.' }, 409); }
  const { archivo, url, texto: textoLibre } = b.data;
  const titulo = (b.data.titulo || archivo?.name || url || 'Información').slice(0, 200);

  let tipo: 'pdf' | 'foto' | 'enlace' | 'texto' | 'excel' = 'texto';
  let entrada: Parameters<typeof leerCatalogo>[1] = { texto: textoLibre };
  let ruta: string | null = null;
  if (archivo && archivo.size) {
    if (archivo.size > 20 * 1024 * 1024) return json({ error: 'El archivo pesa más de 20 MB' }, 400);
    // El tipo se revisa antes de guardar nada
    const esTexto = /csv|text|sheet|excel/.test(archivo.type) || /\.(csv|txt)$/i.test(archivo.name);
    if (archivo.type !== 'application/pdf' && !archivo.type.startsWith('image/') && !esTexto) return json({ error: 'Usa PDF, foto, CSV o texto. Si es Excel, guárdalo como CSV.' }, 400);
    const datos = Buffer.from(await archivo.arrayBuffer());
    ruta = `${negocioId}/${crypto.randomUUID()}-${archivo.name.replace(/[^\w.-]/g, '_')}`;
    await p.sb.storage.from('conocimiento').upload(ruta, datos, { contentType: archivo.type });
    if (archivo.type === 'application/pdf') { tipo = 'pdf'; entrada = { pdfBase64: datos.toString('base64') }; }
    else if (archivo.type.startsWith('image/')) { tipo = 'foto'; entrada = { imagenBase64: datos.toString('base64'), mime: archivo.type }; }
    else { tipo = 'excel'; entrada = { texto: datos.toString('utf8').slice(0, 200000) }; }
  } else if (url) {
    tipo = 'enlace';
    if (!/^https?:\/\//i.test(url)) return json({ error: 'El enlace debe empezar por http' }, 400);
    // Solo páginas públicas de internet: nunca la red interna ni los metadatos del servidor
    const html = await bajarTextoPublico(url);
    if (html === null) return json({ error: 'No pudimos abrir el enlace. Debe ser una página pública de internet.' }, 400);
    entrada = { texto: html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120000) };
  } else if (!textoLibre) return json({ error: 'Sube un archivo, pega un enlace o escribe el texto' }, 400);

  let leido: Awaited<ReturnType<typeof leerCatalogo>>;
  try { leido = await leerCatalogo(claude, entrada); }
  catch (e) { console.error('[conocimiento]', e); return json({ error: problemaDeClave(e) ?? 'La IA no pudo leer el material. Intenta de nuevo.' }, 502); }
  const { data: item } = await p.sb.from('conocimiento').insert({ negocio_id: negocioId, tipo, titulo, archivo_path: ruta, url: url || null, contenido: leido.texto, procesado: true }).select('id').single();
  if (leido.preguntas.length) {
    await p.sb.from('preguntas').insert(leido.preguntas.map((q) => ({ negocio_id: negocioId, pregunta: q.pregunta, respuesta: q.respuesta, origen: 'catalogo', aprobada: false })));
  }
  return json({ ok: true, id: item?.id, preguntas: leido.preguntas.length });
}
