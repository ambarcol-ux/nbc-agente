import { NextResponse } from 'next/server';
import { usuario } from '@/lib/supabase';
export async function POST(req: Request) {
  await (await usuario()).auth.signOut();
  return NextResponse.redirect(new URL('/', req.url), 303);
}
