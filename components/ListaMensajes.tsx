'use client';
import { useLayoutEffect, useRef, useState } from 'react';

/** Caja de mensajes: abre en el último y baja sola con los nuevos, salvo que la persona esté leyendo más arriba. */
export default function ListaMensajes({ ultimo, children }: { ultimo: string | null; children: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const [abajo, setAbajo] = useState(true);
  const [visto, setVisto] = useState(ultimo);
  const bajar = () => { const el = caja.current; if (el) el.scrollTop = el.scrollHeight; };
  useLayoutEffect(() => { if (abajo) bajar(); }, [ultimo, abajo]);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={caja} className="max-h-[60vh] flex-1 space-y-2 overflow-y-auto bg-fondo/60 p-5 text-sm lg:max-h-none" onScroll={(e) => {
        const el = e.currentTarget, fin = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        if (fin || abajo) setVisto(ultimo);
        setAbajo(fin);
      }}>{children}</div>
      {!abajo && visto !== ultimo && <button type="button" onClick={bajar} className="boton boton-primario absolute bottom-3 left-1/2 -translate-x-1/2 py-1.5 text-xs shadow-lg">Mensajes nuevos ↓</button>}
    </div>
  );
}
