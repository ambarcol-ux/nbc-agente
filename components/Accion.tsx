'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Botón que llama a una API y refresca la página. */
export default function Accion({ url, cuerpo, metodo = 'POST', children, clase = 'boton boton-linea text-sm', confirmar }: {
  url: string; cuerpo: Record<string, unknown>; metodo?: string; children: React.ReactNode; clase?: string; confirmar?: string;
}) {
  const r = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  return (
    <span className="inline-flex flex-col">
      <button className={clase} disabled={cargando} onClick={async () => {
        if (confirmar && !window.confirm(confirmar)) return;
        setCargando(true); setError('');
        const res = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
        const j = await res.json().catch(() => ({}));
        setCargando(false);
        if (!res.ok) setError(j.error ?? 'Algo falló'); else r.refresh();
      }}>{cargando ? 'Un momento…' : children}</button>
      {error && <span className="mt-1 text-xs text-red-400">{error}</span>}
    </span>
  );
}
