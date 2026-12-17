import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

/** Cliente con permisos totales. Solo en el servidor (webhooks, cron, procesos). */
export function admin() {
  return createClient(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

/** Cliente del usuario que inició sesión (respeta RLS). */
export async function usuario() {
  const store = await cookies();
  return createServerClient(url(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (lista) => {
        try { lista.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* en Server Components no se puede escribir */ }
      },
    },
  });
}

export type Sesion = { userId: string; esAdmin: boolean; agenciaId: string | null; negocioIds: string[] };

export async function sesion(): Promise<Sesion | null> {
  const sb = await usuario();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from('miembros').select('rol, agencia_id, negocio_id').eq('user_id', user.id);
  const filas = data ?? [];
  const adm = filas.find((f) => f.rol === 'admin_agencia');
  return {
    userId: user.id,
    esAdmin: !!adm,
    agenciaId: adm?.agencia_id ?? null,
    negocioIds: filas.filter((f) => f.negocio_id).map((f) => f.negocio_id as string),
  };
}
