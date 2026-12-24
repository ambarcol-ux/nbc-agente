'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Caja para responder como persona del negocio, con la sugerencia de la IA (como en el ERP). */
export default function Responder({ negocioId, contactoId, sugerencia, iaDisponible = true }: { negocioId: string; contactoId: string; sugerencia?: string | null; iaDisponible?: boolean }) {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [pensando, setPensando] = useState(false);
  // Sugerencia pedida con el botón; deja de valer cuando llega otra más nueva del servidor
  const [propia, setPropia] = useState<{ texto: string; sobre: string | null } | null>(null);
  const r = useRouter();
  const delServidor = sugerencia ?? null;
  const sug = propia && propia.sobre === delServidor ? propia.texto : delServidor;
  const llamar = (cuerpo: Record<string, unknown>) => fetch('/api/conversacion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, contacto_id: contactoId, ...cuerpo }) });
  return (
    <div className="space-y-2">
      {iaDisponible && (
        <div className="flex flex-wrap items-start gap-2 rounded-xl border border-dashed border-primario/40 bg-primario-suave/40 p-2.5 text-sm">
          <span className="chip shrink-0">IA</span>
          <p className="min-w-0 flex-1 whitespace-pre-wrap text-texto/90">{pensando ? 'La IA está pensando…' : sug ?? <span className="text-suave">Sin sugerencia pendiente. Aparece cuando el cliente escribe.</span>}</p>
          <div className="flex gap-1.5">
            {sug && !pensando && <button type="button" className="boton boton-primario py-1 text-xs" onClick={() => setTexto(sug)}>Usar sugerencia</button>}
            <button type="button" disabled={pensando} className="boton boton-linea py-1 text-xs" onClick={async () => {
              setPensando(true); setError('');
              const res = await llamar({ accion: 'sugerir' }); const j = await res.json(); setPensando(false);
              if (!res.ok) setError(j.error); else setPropia({ texto: j.sugerencia, sobre: delServidor });
            }}>Sugerir con IA</button>
          </div>
        </div>
      )}
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); setError('');
        const res = await llamar({ accion: 'responder', texto });
        const j = await res.json();
        if (!res.ok) setError(j.error); else { setTexto(''); setPropia(null); r.refresh(); }
      }}>
        <textarea rows={texto.length > 90 ? 3 : 1} className="campo resize-none" placeholder="Escribe como persona del negocio…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="boton boton-primario self-end">Enviar</button>
      </form>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
