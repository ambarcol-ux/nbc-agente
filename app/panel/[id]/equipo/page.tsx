import { revalidatePath } from 'next/cache';
import { permiso } from '@/lib/api';
import { admin, sesion } from '@/lib/supabase';
import { invitarUsuario } from '@/lib/invitar';
import { PLANES, conMensajes, type Plan } from '@/lib/planes';

async function puedeAdministrar(negocioId: string) {
  const p = await permiso(negocioId);
  const s = await sesion();
  if (!p || !s) return null;
  const { data: yo } = await admin().from('miembros').select('rol').eq('user_id', s.userId).eq('negocio_id', negocioId).maybeSingle();
  return s.esAdmin || yo?.rol === 'dueno' ? p : null;
}

async function invitar(negocioId: string, f: FormData) {
  'use server';
  const p = await puedeAdministrar(negocioId);
  if (!p) return;
  const sb = admin();
  const { count } = await sb.from('miembros').select('user_id', { count: 'exact', head: true }).eq('negocio_id', negocioId);
  if ((count ?? 0) >= PLANES[p.negocio.plan as Plan].usuarios) return; // límite de usuarios del plan
  const correo = String(f.get('correo') ?? '').trim().toLowerCase();
  if (!correo.includes('@')) return;
  const userId = await invitarUsuario(correo);
  if (userId) await sb.from('miembros').insert({ user_id: userId, negocio_id: negocioId, rol: 'equipo' });
  revalidatePath(`/panel/${negocioId}/equipo`);
}

async function quitar(negocioId: string, userId: string) {
  'use server';
  const p = await puedeAdministrar(negocioId);
  if (!p) return;
  await admin().from('miembros').delete().eq('negocio_id', negocioId).eq('user_id', userId).eq('rol', 'equipo');
  revalidatePath(`/panel/${negocioId}/equipo`);
}

export default async function Equipo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await permiso(id);
  if (!p) return null;
  const sb = admin();
  const { data: miembros } = await sb.from('miembros').select('user_id, rol').eq('negocio_id', id);
  const lista = await Promise.all((miembros ?? []).map(async (m) => ({ ...m, correo: (await sb.auth.admin.getUserById(m.user_id)).data.user?.email ?? '—' })));
  const { data: asignados } = await sb.from('contactos').select('asignado_a').eq('negocio_id', id).eq('en_humano', true).not('asignado_a', 'is', null);
  const limite = PLANES[p.negocio.plan as Plan].usuarios;
  const administra = !!(await puedeAdministrar(id));
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-3xl">Equipo</h1>
      <p className="text-sm text-suave">Tu plan incluye {limite} {limite === 1 ? 'usuario' : 'usuarios'}. Cada persona entra con su correo{conMensajes(p.negocio.plan) ? ' y ve las conversaciones que tomó' : ''}.</p>
      <ul className="tarjeta divide-y divide-borde">
        {lista.map((m) => (
          <li key={m.user_id} className="flex items-center gap-3 p-4 text-sm">
            <span>{m.correo}</span><span className="chip">{m.rol === 'dueno' ? 'Dueño' : 'Equipo'}</span>
            {conMensajes(p.negocio.plan) && <span className="text-suave">{(asignados ?? []).filter((a) => a.asignado_a === m.user_id).length} chats a cargo</span>}
            {administra && m.rol === 'equipo' && <form action={quitar.bind(null, id, m.user_id)} className="ml-auto"><button className="text-suave underline">Quitar</button></form>}
          </li>
        ))}
      </ul>
      {administra && lista.length < limite && (
        <form action={invitar.bind(null, id)} className="tarjeta flex gap-3 p-4">
          <input name="correo" type="email" required placeholder="correo@negocio.com" className="campo" />
          <button className="boton boton-primario whitespace-nowrap">Invitar</button>
        </form>
      )}
      {lista.length >= limite && <p className="text-sm text-suave">Llegaste al límite de usuarios de tu plan. Para agregar más, escríbenos por soporte.</p>}
    </div>
  );
}
