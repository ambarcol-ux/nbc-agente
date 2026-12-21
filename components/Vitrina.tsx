'use client';
import { useState } from 'react';
import PlanoLotes, { COLOR_LOTE, type LotePlano } from './PlanoLotes';
import { valorCuota } from '@/lib/lotes';

export type LoteVitrina = LotePlano & { area: number; precio: number | null; foto: string | null; descripcion: string | null };
type Proyecto = { nombre: string; plano: string | null; separacion: number; inicial_pct: number; cuotas_max: number; interes_mensual_pct: number };
const pesos = (v: number) => '$' + Math.round(v).toLocaleString('es-CO');

/** Plano público, ficha del lote y simulador de cuotas, con botón a WhatsApp que lleva el código del vendedor. */
export default function Vitrina({ proyecto: p, lotes, wa, codigo, inicial }: { proyecto: Proyecto; lotes: LoteVitrina[]; wa: string; codigo: string | null; inicial: string | null }) {
  const [id, setId] = useState(inicial);
  const l = lotes.find((x) => x.id === id) ?? null;
  const elegir = (x: string) => { setId(x); const u = new URL(window.location.href); u.searchParams.set('l', x); window.history.replaceState(null, '', u); };
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="tarjeta min-w-0 p-4"><PlanoLotes lotes={lotes} plano={p.plano} elegido={id} alElegir={elegir} /></div>
      <aside className="tarjeta h-fit p-5">
        {!l ? <p className="text-sm text-suave">Toca un lote en el plano para ver su área, su precio y cuánto pagarías al mes.</p> : <Ficha key={l.id} l={l} p={p} wa={wa} codigo={codigo} />}
      </aside>
    </div>
  );
}

function Ficha({ l, p, wa, codigo }: { l: LoteVitrina; p: Proyecto; wa: string; codigo: string | null }) {
  const [pct, setPct] = useState(p.inicial_pct);
  const [n, setN] = useState(p.cuotas_max);
  const libre = l.estado === 'disponible' && l.precio !== null;
  const inicial = libre ? Math.min(l.precio!, Math.max((l.precio! * pct) / 100, p.separacion)) : 0;
  const cuota = libre ? valorCuota(l.precio! - inicial, n, p.interes_mensual_pct) : 0;
  const texto = `Hola, me interesa el lote ${l.etiqueta} de ${p.nombre}${codigo ? `. Mi código es ${codigo}` : ''}`;
  return (
    <div className="space-y-3">
      {l.foto && <img src={l.foto} alt={`Lote ${l.etiqueta}`} className="aspect-[4/3] w-full rounded-xl object-cover" />}
      <div className="flex items-center gap-2"><h2 className="mr-auto text-2xl">Lote {l.etiqueta}</h2><span className="chip">{COLOR_LOTE[l.estado].nombre}</span></div>
      <p className="text-sm text-suave">{p.nombre} · {l.area.toLocaleString('es-CO')} m²</p>
      {l.descripcion && l.descripcion !== `${l.area} m²` && <p className="text-sm">{l.descripcion}</p>}
      {libre ? (<>
        <p className="font-serif text-3xl">{pesos(l.precio!)}</p>
        {p.cuotas_max > 0 && <div className="space-y-3 rounded-xl bg-fondo p-4">
          <p className="font-semibold">Simula tu cuota</p>
          <label className="block text-sm">Cuota inicial: {pct} % ({pesos(inicial)})<input type="range" min={p.inicial_pct} max={100} step={1} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="w-full accent-[var(--primario)]" /></label>
          <label className="block text-sm">Plazo: {n} {n === 1 ? 'mes' : 'meses'}<input type="range" min={1} max={p.cuotas_max} value={n} onChange={(e) => setN(Number(e.target.value))} className="w-full accent-[var(--primario)]" /></label>
          <p className="text-sm">Pagarías <b className="font-serif text-2xl">{pesos(cuota)}</b> al mes</p>
          <p className="text-xs text-suave">{p.separacion > 0 ? `Separas con ${pesos(p.separacion)}, que hacen parte de la cuota inicial. ` : ''}{p.interes_mensual_pct ? `Incluye interés de ${p.interes_mensual_pct} % mensual. ` : 'Sin intereses. '}Es una simulación; el plan final queda en la promesa.</p>
        </div>}
        {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(texto)}`} target="_blank" className="boton boton-primario w-full">Lo quiero, escribir por WhatsApp</a>}
      </>) : <p className="text-sm text-suave">Este lote ya no está disponible. Elige uno verde en el plano.</p>}
    </div>
  );
}
