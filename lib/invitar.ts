import { admin } from './supabase';

/**
 * Invita por correo (o reutiliza la cuenta si ya existe) y devuelve el id del usuario.
 * Con contraseña, crea la cuenta lista para entrar y no envía correo. A una cuenta que ya existe no se le cambia la contraseña.
 */
export async function invitarUsuario(correo: string, clave?: string) {
  const sb = admin();
  const origen = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
  const inv = clave ? await sb.auth.admin.createUser({ email: correo, password: clave, email_confirm: true })
    : await sb.auth.admin.inviteUserByEmail(correo, { redirectTo: `${origen}/auth/callback` });
  let userId = inv.data.user?.id;
  if (!userId) { // ya tenía cuenta
    const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
    userId = data.users.find((u) => u.email?.toLowerCase() === correo.toLowerCase())?.id;
  }
  return userId;
}
