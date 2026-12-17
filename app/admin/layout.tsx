import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/supabase';

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const s = await sesion();
  if (!s?.esAdmin) redirect('/panel');
  return (
    <div>
      <header className="border-b border-borde">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-3 text-sm">
          <span className="font-serif text-xl">Administración</span>
          {[['', 'Clientes'], ['nuevo', 'Cliente nuevo'], ['instrucciones', 'Neuroventas'], ['plantillas', 'Plantillas por sector'], ['soporte', 'Soporte'], ['finanzas', 'Finanzas'], ['ayuda', 'Videos de ayuda'], ['marca', 'Marca blanca']].map(([r, n]) => <Link key={r} href={`/admin/${r}`} className="text-suave hover:text-texto">{n}</Link>)}
          <form action="/salir" method="post" className="ml-auto"><button className="text-suave">Salir</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
