import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { DEMO } from './lib/demo';

// Refresca la sesión y manda a /entrar a quien no ha iniciado sesión.
export async function proxy(req: NextRequest) {
  if (DEMO) return NextResponse.next(); // modo demo: sin inicio de sesión
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        lista.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL('/entrar', req.url));
  return res;
}

export const config = { matcher: ['/panel/:path*', '/admin/:path*', '/cuenta'] };
