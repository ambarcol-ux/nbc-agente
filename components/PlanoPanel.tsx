'use client';
import { useRouter } from 'next/navigation';
import PlanoLotes, { type LotePlano } from './PlanoLotes';

/** El plano dentro del panel: al tocar un lote abre su ficha. */
export default function PlanoPanel({ lotes, plano, elegido, base }: { lotes: LotePlano[]; plano: string | null; elegido: string | null; base: string }) {
  const r = useRouter();
  return <PlanoLotes lotes={lotes} plano={plano} elegido={elegido} alElegir={(id) => r.push(`${base}&l=${id}`, { scroll: false })} />;
}
