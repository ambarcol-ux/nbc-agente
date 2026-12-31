import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { DEMO, clienteDemo } from './demo';
import { datosToken, sesionVencida } from './vigencia';

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

/** Cliente con permisos totales. Solo en el servidor (webhooks, cron, procesos). */
export function admin(): ReturnType<typeof adminReal> {
  return DEMO ? clienteDemo() : adminReal();
}
function adminReal() {
  return createClient(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}

/** Cliente del usuario que inició sesión (respeta RLS). */
export async function usuario(): Promise<Awaited<ReturnType<typeof usuarioReal>>> {
  if (DEMO) return clienteDemo((await cookies()).get('demo_rol')?.value === 'admin' ? 'admin' : 'cliente');
  return usuarioReal();
}
async function usuarioReal() {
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

/** Id de quien inició sesión, o null si no hay sesión o ya venció. No revisa la firma: úsalo después de una consulta con RLS o de getUser. */
export async function usuarioVigente(sb: Awaited<ReturnType<typeof usuario>>): Promise<string | null> {
  if (DEMO) return (await sb.auth.getUser()).data.user?.id ?? null;
  const d = datosToken((await sb.auth.getSession()).data.session?.access_token);
  return d?.sub && !sesionVencida(d) ? d.sub : null;
}

export type Sesion = { userId: string; esAdmin: boolean; agenciaId: string | null; negocioIds: string[] };

export async function sesion(): Promise<Sesion | null> {
  const sb = await usuario();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !(await usuarioVigente(sb))) return null;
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
