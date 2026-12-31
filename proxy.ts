import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { DEMO } from './lib/demo';
import { politica } from './lib/csp';
import { datosToken, sesionVencida } from './lib/vigencia';

const PRIVADAS = /^\/(panel|admin|cuenta)(\/|$)/;

// Pone la CSP con nonce, refresca la sesión y manda a /entrar a quien no ha iniciado sesión o ya se le venció.
export async function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID()), csp = politica(nonce);
  const seguir = () => {
    const h = new Headers(req.headers); // se arma cada vez: la sesión renovada cambia las cookies de la petición
    h.set('x-nonce', nonce);
    h.set('content-security-policy', csp); // de aquí toma Next el nonce para sus scripts
    const r = NextResponse.next({ request: { headers: h } });
    r.headers.set('content-security-policy', csp);
    return r;
  };
  if (DEMO || !PRIVADAS.test(req.nextUrl.pathname)) return seguir(); // páginas públicas y modo demo: sin inicio de sesión
  let res = seguir();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => req.cookies.set(name, value));
        res = seguir();
        lista.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  const vencida = !!user && sesionVencida(datosToken((await sb.auth.getSession()).data.session?.access_token));
  if (vencida) await sb.auth.signOut({ scope: 'local' }); // también la cierra en Supabase
  if (user && !vencida) return res;
  const salida = NextResponse.redirect(new URL('/entrar', req.url));
  res.cookies.getAll().forEach((c) => salida.cookies.set(c));
  return salida;
}

// Debe coincidir con RUTAS_NONCE de lib/csp.ts (Next exige que esté escrito aquí)
export const config = { matcher: ['/(panel|admin|cuenta|entrar|agendar|aliado|c|catalogo|firmar|llegada|lotes|marcar|proveedor)/:path*'] };
