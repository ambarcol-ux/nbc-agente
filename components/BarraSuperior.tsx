import Link from 'next/link';
import Icono from './Icono';

/** Barra superior del panel: título, buscador, avisos y la persona que entró. */
export default function BarraSuperior({ titulo, subtitulo, extra, iniciales }: { titulo: string; subtitulo?: React.ReactNode; extra?: React.ReactNode; iniciales: string }) {
  return (
    <header className="sticky top-0 z-10 border-b border-borde bg-tarjeta/85 backdrop-blur">
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 lg:px-8">
        <div className="mr-auto min-w-0">
          <p className="truncate font-serif text-lg">{titulo}</p>
          {subtitulo && <div className="flex items-center gap-2 text-xs text-suave">{subtitulo}</div>}
        </div>
        <label className="hidden items-center gap-2 rounded-xl border border-borde bg-fondo px-3 py-2 text-sm text-suave md:flex">
          <Icono n="buscar" className="h-4 w-4" /><input placeholder="Buscar" className="w-44 bg-transparent outline-none placeholder:text-suave" />
        </label>
        {extra}
        <span className="grid h-9 w-9 place-items-center rounded-full border border-borde text-suave"><Icono n="campana" className="h-[18px] w-[18px]" /></span>
        <Link href="/cuenta" title="Cambiar contraseña" aria-label="Cambiar contraseña" className="grid h-9 w-9 place-items-center rounded-full bg-primario text-xs font-semibold text-white">{iniciales}</Link>
        <form action="/salir" method="post"><button title="Salir" className="grid h-9 w-9 place-items-center rounded-full text-suave hover:bg-fondo"><Icono n="salir" className="h-[18px] w-[18px]" /></button></form>
      </div>
    </header>
  );
}
