import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PLANES, type Plan } from '@/lib/planes';
import { sesion, usuario } from '@/lib/supabase';

export default async function Panel() {
  const s = await sesion();
  if (!s) redirect('/entrar');
  if (s.esAdmin) redirect('/admin');
  if (s.negocioIds.length === 1) redirect(`/panel/${s.negocioIds[0]}`);
  const { data } = await (await usuario()).from('negocios').select('id, nombre, plan').in('id', s.negocioIds);
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <h1 className="text-3xl">Tus negocios</h1>
      {!data?.length && <p className="mt-4 text-suave">Tu usuario aún no tiene un negocio asignado. Escríbenos y lo activamos.</p>}
      <ul className="mt-6 space-y-3">{data?.map((n) => <li key={n.id}><Link className="tarjeta block p-4" href={`/panel/${n.id}`}>{n.nombre} <span className="chip ml-2">{PLANES[n.plan as Plan]?.nombre ?? n.plan}</span></Link></li>)}</ul>
    </main>
  );
}
