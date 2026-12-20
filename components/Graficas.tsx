'use client';
import { useState } from 'react';

const fechaCorta = (f: string) => new Date(f + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

/** Área de una sola serie con cruz y globo al pasar el cursor. */
export function Area({ datos, unidad = 'conversaciones' }: { datos: { fecha: string; n: number }[]; unidad?: string }) {
  const [i, setI] = useState<number | null>(null);
  const W = 640, H = 220, pi = 34, pd = 12, ps = 14, pinf = 26;
  const max = Math.max(4, ...datos.map((d) => d.n));
  const tope = Math.ceil(max / 4) * 4;
  const x = (k: number) => pi + (k * (W - pi - pd)) / Math.max(1, datos.length - 1);
  const y = (v: number) => ps + (1 - v / tope) * (H - ps - pinf);
  // Curva suave (Catmull-Rom a Bézier)
  const pts = datos.map((d, k) => [x(k), y(d.n)] as const);
  let linea = pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  for (let k = 0; k < pts.length - 1; k++) {
    const p0 = pts[k - 1] ?? pts[k], p1 = pts[k], p2 = pts[k + 1], p3 = pts[k + 2] ?? p2;
    linea += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  const relleno = pts.length ? `${linea} L${x(pts.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : '';
  const marcas = [0, 1, 2, 3, 4].map((k) => (tope / 4) * k);
  const cadaX = Math.max(1, Math.ceil(datos.length / 6));
  const mover = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setI(Math.max(0, Math.min(datos.length - 1, Math.round(((px - pi) / (W - pi - pd)) * (datos.length - 1)))));
  };
  const sel = i !== null ? datos[i] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" onPointerMove={mover} onPointerLeave={() => setI(null)} role="img" aria-label={`Gráfica de ${unidad} por día`}>
        <defs><linearGradient id="relleno-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--primario)" stopOpacity=".22" /><stop offset="1" stopColor="var(--primario)" stopOpacity="0" /></linearGradient></defs>
        {marcas.map((m) => <g key={m}><line x1={pi} x2={W - pd} y1={y(m)} y2={y(m)} stroke="var(--borde)" strokeDasharray={m ? '3 4' : undefined} /><text x={pi - 8} y={y(m) + 4} textAnchor="end" fontSize="10" fill="var(--suave)">{m}</text></g>)}
        {datos.map((d, k) => (k % cadaX === 0 || k === datos.length - 1) && <text key={d.fecha} x={x(k)} y={H - 6} textAnchor={k === datos.length - 1 ? "end" : k === 0 ? "start" : "middle"} fontSize="10" fill="var(--suave)">{fechaCorta(d.fecha)}</text>)}
        <path d={relleno} fill="url(#relleno-area)" />
        <path d={linea} fill="none" stroke="var(--primario)" strokeWidth={2} strokeLinecap="round" />
        {sel && i !== null && <g><line x1={x(i)} x2={x(i)} y1={ps} y2={y(0)} stroke="var(--suave)" strokeOpacity=".5" /><circle cx={x(i)} cy={y(sel.n)} r={5} fill="var(--primario)" stroke="var(--tarjeta)" strokeWidth={2} /></g>}
      </svg>
      {sel && i !== null && (
        <div className="pointer-events-none absolute -translate-x-1/2 rounded-lg bg-menu px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(sel.n) / H) * 100 - 24}%` }}>
          <b>{sel.n}</b> {unidad}<span className="block text-[10px] text-menu-texto">{fechaCorta(sel.fecha)}</span>
        </div>
      )}
    </div>
  );
}

/** Dona con leyenda y valores (la identidad nunca depende solo del color). */
export function Dona({ partes, centro, subcentro }: { partes: { nombre: string; valor: number; color: string }[]; centro: string; subcentro?: string }) {
  const [h, setH] = useState<number | null>(null);
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  const R = 70, G = 16, C = 2 * Math.PI * R;
  const inicios = partes.map((_, k) => partes.slice(0, k).reduce((s, p) => s + (p.valor / total) * C, 0));
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label={partes.map((p) => `${p.nombre}: ${p.valor}`).join(', ')}>
          <circle cx="90" cy="90" r={R} fill="none" stroke="var(--fondo)" strokeWidth={G} />
          {partes.map((p, k) => {
            const largo = (p.valor / total) * C, hueco = partes.filter((q) => q.valor).length > 1 ? 3 : 0;
            const el = p.valor ? <circle key={p.nombre} cx="90" cy="90" r={R} fill="none" stroke={p.color} strokeWidth={h === k ? G + 4 : G} strokeLinecap="butt"
              strokeDasharray={`${Math.max(0, largo - hueco)} ${C}`} strokeDashoffset={-inicios[k]} onPointerEnter={() => setH(k)} onPointerLeave={() => setH(null)} className="cursor-pointer transition-all" /> : null;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>{h !== null ? <><p className="font-serif text-3xl">{Math.round((partes[h].valor / total) * 100)} %</p><p className="text-xs text-suave">{partes[h].nombre}</p></> : <><p className="font-serif text-3xl">{centro}</p>{subcentro && <p className="text-xs text-suave">{subcentro}</p>}</>}</div>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {partes.map((p, k) => (
          <li key={p.nombre} onPointerEnter={() => setH(k)} onPointerLeave={() => setH(null)} className={`flex items-center gap-2 rounded-lg px-2 py-1 ${h === k ? 'bg-fondo' : ''}`}>
            <span className="punto" style={{ background: p.color }} /><span className="mr-auto">{p.nombre}</span><b>{p.valor}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras por hora del día; las de la noche se ven más suaves. */
export function Horas({ datos }: { datos: number[] }) {
  const [h, setH] = useState<number | null>(null);
  const max = Math.max(1, ...datos);
  return (
    <div>
      <div className="relative flex h-32 items-end gap-[3px]">
        {datos.map((v, k) => (
          <div key={k} className="flex h-full flex-1 items-end" onPointerEnter={() => setH(k)} onPointerLeave={() => setH(null)}>
            <div className="w-full rounded-t-[4px] transition-opacity" style={{ height: `${Math.max(2, (v / max) * 100)}%`, background: k >= 19 || k < 7 ? 'var(--primario-suave)' : 'var(--primario)', opacity: h === null || h === k ? 1 : 0.5 }} />
          </div>
        ))}
        {h !== null && <div className="pointer-events-none absolute -top-2 rounded-lg bg-menu px-2 py-1 text-xs text-white" style={{ left: `${(h / 24) * 100}%` }}>{h}:00 · <b>{datos[h]}</b></div>}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-suave"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
      <p className="mt-2 flex items-center gap-3 text-xs text-suave"><span className="flex items-center gap-1"><span className="punto bg-primario" />Día</span><span className="flex items-center gap-1"><span className="punto bg-primario-suave" />Noche (7 p. m. a 7 a. m.)</span></p>
    </div>
  );
}
