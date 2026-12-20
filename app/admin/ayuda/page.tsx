import { revalidatePath } from 'next/cache';
import { sesion, usuario } from '@/lib/supabase';
import type { Video } from '@/lib/soporte';

async function guardar(f: FormData) {
  'use server';
  const s = await sesion();
  if (!s?.esAdmin || !s.agenciaId) return;
  // Una línea por video: tema | título | enlace
  const videos: Video[] = String(f.get('videos') ?? '').split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p.length >= 3 && /^https?:\/\//.test(p[2]))
    .map(([tema, titulo, url]) => ({ tema, titulo, url }));
  await (await usuario()).from('agencias').update({ videos }).eq('id', s.agenciaId);
  revalidatePath('/admin/ayuda');
}

export default async function AdminAyuda() {
  const s = await sesion();
  const { data } = await (await usuario()).from('agencias').select('videos').eq('id', s?.agenciaId ?? '').maybeSingle();
  const texto = ((data?.videos ?? []) as Video[]).map((v) => `${v.tema ?? 'General'} | ${v.titulo} | ${v.url}`).join('\n');
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-3xl">Videos de ayuda</h1>
      <p className="text-sm text-suave">Una línea por video: <code>tema | título | enlace</code> (YouTube, Loom o Vimeo). Los ven todos tus clientes en su Centro de ayuda, y el asistente de soporte los recomienda.</p>
      <form action={guardar} className="space-y-3">
        <textarea name="videos" defaultValue={texto} rows={14} className="campo font-mono text-sm" placeholder={'Empezar | Cómo conectar tu WhatsApp | https://youtu.be/...\nCRM | Cómo tomar una conversación | https://www.loom.com/share/...'} />
        <button className="boton boton-primario">Guardar</button>
      </form>
    </div>
  );
}
