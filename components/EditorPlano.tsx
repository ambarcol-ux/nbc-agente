'use client';
import { useRef, useState, useTransition } from 'react';
import type { LotePlano } from './PlanoLotes';

type Punto = [number, number];
type Accion = (dato: string) => Promise<{ error?: string }>;

/** Reduce la imagen en el navegador (máximo 1.600 px) para guardarla liviana. */
async function reducir(f: File) {
  const img = await createImageBitmap(f);
  for (const [lado, calidad] of [[1600, 0.8], [1400, 0.65], [1100, 0.55]]) {
    const k = Math.min(1, lado / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const d = c.toDataURL('image/jpeg', calidad);
    if (d.length <= 700_000) return d;
  }
  throw new Error('La imagen es muy pesada. Prueba con una más sencilla.');
}

/** Subir el plano y dibujar cada lote tocando sus esquinas. */
export default function EditorPlano({ lotes, plano, subir, dibujar }: { lotes: LotePlano[]; plano: string | null; subir: Accion; dibujar: (loteId: string, puntos: Punto[] | null) => Promise<{ error?: string }> }) {
  const [sel, setSel] = useState(lotes.find((l) => !l.poligono)?.id ?? lotes[0]?.id ?? '');
  const [puntos, setPuntos] = useState<Punto[]>([]);
  const [error, setError] = useState('');
  const [ocupado, iniciar] = useTransition();
  const caja = useRef<HTMLDivElement>(null);
  const enviar = (f: () => Promise<{ error?: string }>, listo?: () => void) => iniciar(async () => {
    setError('');
    try { const r = await f(); if (r.error) setError(r.error); else listo?.(); } catch (e) { setError((e as Error).message || 'No se pudo guardar'); }
  });
  const tocar = (e: React.MouseEvent) => {
    const r = caja.current!.getBoundingClientRect();
    const n = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100;
    if (puntos.length < 40) setPuntos([...puntos, [n(((e.clientX - r.left) / r.width) * 100), n(((e.clientY - r.top) / r.height) * 100)]]);
  };
  const guardar = () => enviar(() => dibujar(sel, puntos), () => {
    // Pasa solo al siguiente lote sin dibujar
    const i = lotes.findIndex((l) => l.id === sel);
    const sig = [...lotes.slice(i + 1), ...lotes.slice(0, i)].find((l) => !l.poligono);
    setPuntos([]); if (sig) setSel(sig.id);
  });
  return (
    <div className="space-y-3">
      <label className="boton boton-linea cursor-pointer text-sm">{ocupado ? 'Guardando…' : plano ? 'Cambiar imagen del plano' : 'Subir imagen del plano'}
        <input type="file" accept="image/*" className="hidden" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) enviar(async () => subir(await reducir(f))); }} /></label>
      {plano && !!lotes.length && (<>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select value={sel} onChange={(e) => { setSel(e.target.value); setPuntos([]); }} className="campo w-52" aria-label="Lote que vas a dibujar">{lotes.map((l) => <option key={l.id} value={l.id}>{l.etiqueta}{l.poligono ? ' ✓' : ''}</option>)}</select>
          <button type="button" className="boton boton-primario text-sm" disabled={ocupado || puntos.length < 3} onClick={guardar}>Guardar lote</button>
          <button type="button" className="boton boton-linea text-sm" disabled={!puntos.length} onClick={() => setPuntos(puntos.slice(0, -1))}>Deshacer punto</button>
          {lotes.find((l) => l.id === sel)?.poligono && <button type="button" className="text-xs text-suave underline" disabled={ocupado} onClick={() => enviar(() => dibujar(sel, null))}>Quitar del plano</button>}
        </div>
        <p className="text-xs text-suave">Toca las esquinas del lote en el plano (mínimo 3) y guarda. Al guardar pasa solo al siguiente.</p>
        <div ref={caja} onClick={tocar} className="relative cursor-crosshair overflow-hidden rounded-xl border border-borde">
          <img src={plano} alt="Plano del proyecto" className="block w-full select-none" draggable={false} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
            {lotes.filter((l) => l.poligono && (l.id !== sel || !puntos.length)).map((l) => <polygon key={l.id} points={l.poligono!.map((p) => p.join(',')).join(' ')} fill="var(--primario)" fillOpacity={l.id === sel ? 0.6 : 0.25} stroke="var(--primario)" vectorEffect="non-scaling-stroke" />)}
            {puntos.length > 1 && <polygon points={puntos.map((p) => p.join(',')).join(' ')} fill="var(--exito)" fillOpacity={0.4} stroke="var(--exito)" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
          </svg>
          {puntos.map((p, i) => <span key={i} style={{ left: `${p[0]}%`, top: `${p[1]}%` }} className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-exito" />)}
        </div></>)}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
