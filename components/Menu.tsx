'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icono from './Icono';

export type ItemMenu = { ruta: string; nombre: string; icono: string; grupo?: string };

/** Menú lateral oscuro (en el celular se vuelve una fila deslizable arriba). `logoCompleto` ya trae el nombre. */
export default function Menu({ base, items, marca, logo, logoCompleto, pie }: { base: string; items: ItemMenu[]; marca: string; logo?: string | null; logoCompleto?: string | null; pie?: React.ReactNode }) {
  const ruta = usePathname();
  const activo = (r: string) => (r === '' ? ruta === base || ruta === base + '/' : ruta.startsWith(`${base}/${r}`));
  return (
    <aside className="bg-menu text-menu-texto lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col">
      <div className="flex items-center gap-2.5 px-5 py-4 lg:py-6">
        {logoCompleto ? <img src={logoCompleto} alt={marca} className="h-9 w-auto" /> : <>
        {logo ? <img src={logo} alt="" className="h-8" /> : <span className="grid h-9 w-9 place-items-center rounded-xl bg-primario font-serif text-sm text-white">{marca.split(' ').map((p) => p[0]).slice(0, 3).join('')}</span>}
        <span className="font-serif text-[15px] leading-tight text-white">{marca}</span></>}
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 text-sm lg:flex-1 lg:flex-col lg:overflow-y-auto lg:pb-6">
        {items.map((it, k) => {
          const titulo = it.grupo && it.grupo !== items[k - 1]?.grupo ? it.grupo : null;
          return (
            <div key={it.ruta} className="contents">
              {titulo && <p className="mt-4 hidden px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 lg:block">{titulo}</p>}
              <Link href={`${base}/${it.ruta}`} className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 transition ${activo(it.ruta) ? 'bg-white/10 text-white' : 'hover:bg-white/5 hover:text-white'}`}>
                <Icono n={it.icono} className={`h-[18px] w-[18px] ${activo(it.ruta) ? 'text-white' : ''}`} />{it.nombre}
              </Link>
            </div>
          );
        })}
      </nav>
      {pie && <div className="hidden border-t border-white/10 p-4 lg:block">{pie}</div>}
    </aside>
  );
}
