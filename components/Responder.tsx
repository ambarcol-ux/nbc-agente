'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function Responder({ negocioId, contactoId }: { negocioId: string; contactoId: string }) {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const r = useRouter();
  return (
    <form className="flex gap-2" onSubmit={async (e) => {
      e.preventDefault(); setError('');
      const res = await fetch('/api/conversacion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, contacto_id: contactoId, accion: 'responder', texto }) });
      const j = await res.json();
      if (!res.ok) setError(j.error); else { setTexto(''); r.refresh(); }
    }}>
      <input className="campo" placeholder="Escribe como persona del negocio…" value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button className="boton boton-primario">Enviar</button>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </form>
  );
}
