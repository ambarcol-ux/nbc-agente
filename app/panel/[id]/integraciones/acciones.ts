'use server';
import { revalidatePath } from 'next/cache';
import { permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';

async function negocioSuperior(id: string) {
  const p = await permiso(id);
  if (!p || p.negocio.plan === 'responde') throw new Error('Disponible en los planes Vende y Crece');
  return p;
}

export async function guardarAgenda(id: string, f: FormData) {
  await negocioSuperior(id);
  const dias = f.getAll('dias').map(Number).filter((d) => d >= 0 && d <= 6);
  const agenda = { duracion_min: Math.max(15, Number(f.get('duracion')) || 60), dias, desde: String(f.get('desde') || '09:00'), hasta: String(f.get('hasta') || '18:00') };
  await admin().from('negocios').update({ agenda, google_calendario: String(f.get('calendario') || 'primary') }).eq('id', id);
  revalidatePath(`/panel/${id}/integraciones`);
}

export async function desconectarGoogle(id: string) {
  await negocioSuperior(id);
  await admin().from('negocios').update({ google_refresh_token: null }).eq('id', id);
  revalidatePath(`/panel/${id}/integraciones`);
}

export async function guardarPasarela(id: string, f: FormData) {
  await negocioSuperior(id);
  const pasarela = String(f.get('pasarela') || '');
  const cambios: Record<string, string | null> = { pasarela: ['wompi', 'bold', 'mercadopago'].includes(pasarela) ? pasarela : null };
  // Las llaves solo se escriben; nunca se vuelven a mostrar en el panel
  const llave = String(f.get('llave') || '').trim(), secreto = String(f.get('secreto') || '').trim();
  if (llave) cambios.pasarela_llave = llave;
  if (secreto) cambios.pasarela_secreto = secreto;
  if (!cambios.pasarela) { cambios.pasarela_llave = null; cambios.pasarela_secreto = null; }
  await admin().from('negocios').update(cambios).eq('id', id);
  revalidatePath(`/panel/${id}/integraciones`);
}
