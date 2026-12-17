import { NextResponse } from 'next/server';
import { usuario } from '@/lib/supabase';

export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get('code');
  if (code) await (await usuario()).auth.exchangeCodeForSession(code);
  return NextResponse.redirect(new URL('/panel', u.origin));
}
