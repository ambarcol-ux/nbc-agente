import { createBrowserClient } from '@supabase/ssr';
import { DEMO, clienteDemo } from './demo';
export const navegador = () => DEMO ? clienteDemo() as ReturnType<typeof real> : real();
const real = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
