'use client';
import { useRef, useState } from 'react';

/** Recuadro para firmar con el dedo o el mouse. Guarda la firma como imagen en un campo oculto. */
export default function Firma({ nombre = 'firma' }: { nombre?: string }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [valor, setValor] = useState('');
  const dibujando = useRef(false);
  const punto = (e: React.PointerEvent) => { const r = lienzo.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (lienzo.current!.width / r.width), (e.clientY - r.top) * (lienzo.current!.height / r.height)]; };
  const ctx = () => { const c = lienzo.current!.getContext('2d')!; c.lineWidth = 2.5; c.lineCap = 'round'; c.strokeStyle = '#1E1B4B'; return c; };
  return (
    <div>
      <canvas ref={lienzo} width={600} height={200} className="w-full touch-none rounded-xl border border-borde bg-white"
        onPointerDown={(e) => { dibujando.current = true; const [x, y] = punto(e); ctx().beginPath(); ctx().moveTo(x, y); lienzo.current!.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!dibujando.current) return; const [x, y] = punto(e); const c = ctx(); c.lineTo(x, y); c.stroke(); }}
        onPointerUp={() => { dibujando.current = false; setValor(lienzo.current!.toDataURL('image/png')); }} />
      <input type="hidden" name={nombre} value={valor} />
      <div className="mt-1 flex justify-between text-xs text-suave"><span>Firma dentro del recuadro</span>
        <button type="button" className="underline" onClick={() => { lienzo.current!.getContext('2d')!.clearRect(0, 0, 600, 200); setValor(''); }}>Borrar</button></div>
    </div>
  );
}
