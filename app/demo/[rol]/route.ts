import { NextResponse } from 'next/server';
import { DEMO, NEGOCIO_DEMO } from '@/lib/demo';

// Demo: entrar como cliente (dueño de un negocio) o como administrador de NBC
export async function GET(req: Request, { params }: { params: Promise<{ rol: string }> }) {
  const { rol } = await params;
  const u = new URL(req.url);
  if (!DEMO) return NextResponse.redirect(new URL('/entrar', u));
  const admin = rol === 'admin';
  const r = NextResponse.redirect(new URL(admin ? '/admin' : `/panel/${NEGOCIO_DEMO}`, u));
  r.cookies.set('demo_rol', admin ? 'admin' : 'cliente', { path: '/', maxAge: 86400 });
  return r;
}
