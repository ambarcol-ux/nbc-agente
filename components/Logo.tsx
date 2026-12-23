import { MARCA } from '@/lib/marca';

/** Logo de la plataforma para fondo claro. Si la marca no tiene logo, su nombre. */
export default function Logo({ className = 'h-9' }: { className?: string }) {
  return MARCA.logo ? <img src={MARCA.logo.claro} alt={MARCA.nombre} className={`w-auto ${className}`} /> : <span className="font-serif text-xl">{MARCA.nombre}</span>;
}
