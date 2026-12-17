'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { admin, sesion, usuario } from '@/lib/supabase';

async function soloAdmin() {
  const s = await sesion();
  if (!s?.esAdmin || !s.agenciaId) throw new Error('Solo el equipo de la agencia');
  return s as typeof s & { agenciaId: string };
}

/** Crea un cliente nuevo e invita al dueño por correo. Paso 2 del flujo: le llega el formulario. */
export async function crearNegocio(f: FormData) {
  const s = await soloAdmin();
  const sb = admin();
  const { data: n, error } = await sb.from('negocios').insert({
    agencia_id: s.agenciaId, nombre: String(f.get('nombre')), plan: String(f.get('plan')), sector: String(f.get('sector')),
  }).select('id').single();
  if (error || !n) throw new Error(error?.message ?? 'No se pudo crear');
  await sb.from('formularios').insert({ negocio_id: n.id, datos: { nombre: String(f.get('nombre')) } });
  const correo = String(f.get('correo') ?? '').trim();
  if (correo) {
    const origen = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
    const inv = await sb.auth.admin.inviteUserByEmail(correo, { redirectTo: `${origen}/auth/callback` });
    let userId = inv.data.user?.id;
    if (!userId) { // ya tenía cuenta
      const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
      userId = data.users.find((u) => u.email?.toLowerCase() === correo.toLowerCase())?.id;
    }
    if (userId) await sb.from('miembros').insert({ user_id: userId, negocio_id: n.id, rol: 'dueno' });
  }
  await sb.from('alertas').insert({ negocio_id: n.id, tipo: 'cliente_nuevo', detalle: `Cliente nuevo: ${f.get('nombre')} (${f.get('plan')}). Formulario enviado a ${correo || 'sin correo'}.` });
  redirect(`/panel/${n.id}`);
}

export async function activar(f: FormData) {
  await soloAdmin();
  const id = String(f.get('negocio_id'));
  await (await usuario()).from('negocios').update({ agente_activo: true, estado: 'activo' }).eq('id', id);
  revalidatePath(`/panel/${id}`, 'layout');
}

export async function pausar(f: FormData) {
  await soloAdmin();
  const id = String(f.get('negocio_id'));
  const activo = f.get('activo') === 'true';
  await (await usuario()).from('negocios').update({ agente_activo: activo, estado: activo ? 'activo' : 'pausado' }).eq('id', id);
  revalidatePath('/admin');
}

/** Instrucciones de neuroventas: NBC las mejora una vez y se actualizan en todos los clientes. */
export async function guardarInstrucciones(f: FormData) {
  const s = await soloAdmin();
  const sb = await usuario();
  const { data: ult } = await sb.from('instrucciones_base').select('version').eq('agencia_id', s.agenciaId).order('version', { ascending: false }).limit(1).maybeSingle();
  await sb.from('instrucciones_base').update({ activa: false }).eq('agencia_id', s.agenciaId);
  await sb.from('instrucciones_base').insert({ agencia_id: s.agenciaId, version: (ult?.version ?? 0) + 1, contenido: String(f.get('contenido')), activa: true });
  revalidatePath('/admin/instrucciones');
}

export async function guardarPlantilla(f: FormData) {
  const s = await soloAdmin();
  const objeciones = String(f.get('objeciones') ?? '').split('\n').map((l) => l.split(/→|->/)).filter((p) => p.length >= 2)
    .map(([o, ...r]) => ({ objecion: o.trim(), respuesta: r.join('→').trim() }));
  await (await usuario()).from('plantillas_sector').upsert({ agencia_id: s.agenciaId, sector: String(f.get('sector')), nombre: String(f.get('nombre')), guion: String(f.get('guion')), objeciones }, { onConflict: 'agencia_id,sector' });
  revalidatePath('/admin/plantillas');
}

export async function guardarMarca(f: FormData) {
  const s = await soloAdmin();
  await (await usuario()).from('agencias').update({
    nombre: String(f.get('nombre')), logo_url: String(f.get('logo_url') || '') || null, color_primario: String(f.get('color_primario')),
    color_secundario: String(f.get('color_secundario')), dominio: String(f.get('dominio') || '') || null, whatsapp_soporte: String(f.get('whatsapp_soporte') || '') || null,
  }).eq('id', s.agenciaId);
  revalidatePath('/admin/marca');
}

export async function guardarNegocio(f: FormData) {
  await soloAdmin();
  const id = String(f.get('negocio_id'));
  const campos = ['plan', 'sector', 'plantilla_seguimiento', 'plantilla_reporte', 'meta_ads_cuenta'] as const;
  const cambios = Object.fromEntries(campos.map((c) => [c, String(f.get(c) ?? '') || null]).filter(([, v]) => v !== null));
  await (await usuario()).from('negocios').update(cambios).eq('id', id);
  const token = String(f.get('meta_ads_token') ?? '').trim();
  if (token) await admin().from('negocios').update({ meta_ads_token: token }).eq('id', id);
  revalidatePath('/admin');
}

export async function estadoTicket(f: FormData) {
  await soloAdmin();
  const id = String(f.get('id'));
  const estado = String(f.get('estado'));
  const sb = await usuario();
  const { data: t } = await sb.from('tickets').select('primera_respuesta_at').eq('id', id).single();
  const ahora = new Date().toISOString();
  await sb.from('tickets').update({ estado, ...(t && !t.primera_respuesta_at ? { primera_respuesta_at: ahora } : {}), ...(estado === 'resuelto' ? { resuelto_at: ahora } : {}) }).eq('id', id);
  revalidatePath('/admin/soporte');
}
