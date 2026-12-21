'use client';
import { cuadricula, type EstadoLote } from '@/lib/lotes';

export type LotePlano = { id: string; manzana: string; etiqueta: string; estado: EstadoLote; poligono: [number, number][] | null };
export const COLOR_LOTE: Record<EstadoLote, { nombre: string; relleno: string }> = {
  disponible: { nombre: 'Disponible', relleno: 'var(--exito)' }, separado: { nombre: 'Separado', relleno: 'var(--tibio)' },
  vendido: { nombre: 'Vendido', relleno: 'var(--caliente)' }, bloqueado: { nombre: 'No disponible', relleno: 'var(--suave)' },
};
const centro = (p: [number, number][]) => [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length];

/** Plano con cada lote pintado según su estado. Los lotes sin dibujar salen debajo, en una cuadrícula por manzana. */
export default function PlanoLotes({ lotes, plano, elegido, alElegir }: { lotes: LotePlano[]; plano: string | null; elegido?: string | null; alElegir: (id: string) => void }) {
  const dibujados = plano ? lotes.filter((l) => l.poligono) : [];
  const sueltos = lotes.filter((l) => !dibujados.includes(l));
  const q = cuadricula(sueltos);
  const capa = (lista: { l: LotePlano; p: [number, number][] }[]) => (<>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      {lista.map(({ l, p }) => (
        <polygon key={l.id} points={p.map((x) => x.join(',')).join(' ')} fill={COLOR_LOTE[l.estado].relleno} fillOpacity={elegido === l.id ? 0.95 : 0.6} stroke={elegido === l.id ? 'var(--texto)' : '#fff'} strokeWidth={elegido === l.id ? 3 : 1.5} vectorEffect="non-scaling-stroke"
          role="button" tabIndex={0} aria-label={`Lote ${l.etiqueta}, ${COLOR_LOTE[l.estado].nombre}`} className="cursor-pointer outline-none hover:[fill-opacity:.85] focus-visible:[fill-opacity:.95]"
          onClick={() => alElegir(l.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alElegir(l.id); } }} />))}
    </svg>
    {lista.map(({ l, p }) => { const [x, y] = centro(p); return <span key={l.id} aria-hidden style={{ left: `${x}%`, top: `${y}%` }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[10px] font-semibold text-white [text-shadow:0_1px_2px_rgba(0,0,0,.7)] sm:text-xs">{l.etiqueta}</span>; })}
  </>);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-3 text-xs text-suave">{(Object.keys(COLOR_LOTE) as EstadoLote[]).filter((e) => lotes.some((l) => l.estado === e)).map((e) => <span key={e} className="flex items-center gap-1.5"><span className="punto" style={{ background: COLOR_LOTE[e].relleno }} />{COLOR_LOTE[e].nombre} ({lotes.filter((l) => l.estado === e).length})</span>)}</div>
      {plano && !!dibujados.length && <div className="relative overflow-hidden rounded-xl border border-borde"><img src={plano} alt="Plano del proyecto" className="block w-full" />{capa(dibujados.map((l) => ({ l, p: l.poligono! })))}</div>}
      {!!sueltos.length && <div className="overflow-x-auto">{!!dibujados.length && <p className="mb-1 mt-3 text-xs text-suave">Aún sin ubicar en el plano</p>}<div className="relative min-w-[560px]" style={{ height: q.filas * 56 }}>{capa(sueltos.map((l) => ({ l, p: q.poligonos.get(l.id)! })))}</div></div>}
      {!lotes.length && <p className="text-sm text-suave">Este proyecto aún no tiene lotes.</p>}
    </div>
  );
}
