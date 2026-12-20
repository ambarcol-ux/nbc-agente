import { usuario } from '@/lib/supabase';
import type { Video } from '@/lib/soporte';

/** Convierte enlaces de YouTube, Loom o Vimeo en su versión para incrustar. */
function incrustar(url: string) {
  const yt = url.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const loom = url.match(/loom\.com\/share\/(\w+)/);
  if (loom) return `https://www.loom.com/embed/${loom[1]}`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return null;
}

// Centro de ayuda: videos cortos que carga NBC desde la administración
export default async function Ayuda({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: n } = await (await usuario()).from('negocios').select('agencia:agencias(videos)').eq('id', id).single();
  const videos = ((n?.agencia as unknown as { videos: Video[] } | null)?.videos ?? []);
  const temas = [...new Set(videos.map((v) => v.tema || 'General'))];
  return (
    <div className="space-y-8">
      <h1 className="text-3xl">Centro de ayuda</h1>
      {!videos.length && <p className="text-suave">Pronto encontrarás aquí videos cortos para usar tu panel. Mientras tanto, el asistente de Soporte te ayuda.</p>}
      {temas.map((t) => (
        <section key={t}>
          <h2 className="mb-3 text-xl">{t}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {videos.filter((v) => (v.tema || 'General') === t).map((v) => {
              const src = incrustar(v.url);
              return (
                <div key={v.url} className="tarjeta overflow-hidden">
                  {src ? <iframe src={src} title={v.titulo} className="aspect-video w-full" allow="fullscreen; picture-in-picture" loading="lazy" />
                    : <a href={v.url} target="_blank" className="flex aspect-video items-center justify-center text-primario-oscuro underline">Ver video</a>}
                  <p className="p-3 text-sm">{v.titulo}</p>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
