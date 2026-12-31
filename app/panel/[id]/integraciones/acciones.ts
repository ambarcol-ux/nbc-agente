'use server';
import { revalidatePath } from 'next/cache';
import { conModulo, permisoDueno, SOLO_DUENO } from '@/lib/api';
import { cifrar } from '@/lib/cifrado';
import type { Modulo } from '@/lib/modulos';
import { admin } from '@/lib/supabase';
import { revocarClave } from '@/lib/tiktok';
import { cuentaTiktok } from '@/lib/tiktok-cuenta';

async function negocioSuperior(id: string, modulo: Modulo = 'agenda') {
  const p = await conModulo(id, modulo);
  if (!p) throw new Error('Activa el módulo para usar esta integración');
  return p;
}
async function exigeDueno(id: string) { if (!(await permisoDueno(id))) throw new Error(SOLO_DUENO); }

export async function guardarAgenda(id: string, f: FormData) {
  await negocioSuperior(id);
  const dias = f.getAll('dias').map(Number).filter((d) => d >= 0 && d <= 6);
  const agenda = { duracion_min: Math.max(15, Number(f.get('duracion')) || 60), dias, desde: String(f.get('desde') || '09:00'), hasta: String(f.get('hasta') || '18:00') };
  // El horario lo ajusta cualquiera del equipo; a qué calendario se conecta, solo el dueño
  const calendario = await permisoDueno(id) ? { google_calendario: String(f.get('calendario') || 'primary') } : {};
  await admin().from('negocios').update({ agenda, ...calendario }).eq('id', id);
  revalidatePath(`/panel/${id}/integraciones`);
}

export async function desconectarGoogle(id: string) {
  await negocioSuperior(id);
  await exigeDueno(id);
  await admin().from('negocios').update({ google_refresh_token: null }).eq('id', id);
  revalidatePath(`/panel/${id}/integraciones`);
}

export async function guardarPasarela(id: string, f: FormData) {
  await negocioSuperior(id, 'pagos');
  await exigeDueno(id);
  const pasarela = String(f.get('pasarela') || '');
  const cambios: Record<string, string | null> = { pasarela: ['wompi', 'bold', 'mercadopago'].includes(pasarela) ? pasarela : null };
  // Las llaves solo se escriben; nunca se vuelven a mostrar en el panel
  const llave = String(f.get('llave') || '').trim(), secreto = String(f.get('secreto') || '').trim();
  if (llave) cambios.pasarela_llave = cifrar(llave);
  if (secreto) cambios.pasarela_secreto = cifrar(secreto);
  if (!cambios.pasarela) { cambios.pasarela_llave = null; cambios.pasarela_secreto = null; }
  await admin().from('negocios').update(cambios).eq('id', id);
  revalidatePath(`/panel/${id}/integraciones`);
}

export async function desconectarTiktok(id: string) {
  await exigeDueno(id);
  const sb = admin();
  // Si TikTok ya había quitado el acceso no hay nada que revocar: igual se borra de aquí
  try { const c = await cuentaTiktok(sb, id); if (c) await revocarClave(c.acceso); }
  catch (e) { console.error('[tiktok desconectar]', id, (e as Error).message); }
  // TikTok exige borrar los datos cuando la cuenta retira el permiso. Va antes que la cuenta para poder reintentar.
  const { error: datos } = await sb.rpc('nbc_borrar_tiktok', { p_negocio: id });
  if (datos) { console.error('[tiktok borrar datos]', id, datos.message); throw new Error('No se pudieron borrar los mensajes de TikTok. Inténtalo de nuevo.'); }
  const { error } = await sb.from('tiktok_cuentas').delete().eq('negocio_id', id);
  if (error) throw new Error('No se pudo desconectar TikTok. Inténtalo de nuevo.');
  revalidatePath(`/panel/${id}/integraciones`);
}
