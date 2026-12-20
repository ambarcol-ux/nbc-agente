'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Caja de texto que envía una respuesta (pregunta sin respuesta o corrección). */
export default function Contestar({ url, cuerpo, metodo = 'POST', inicial = '', boton = 'Guardar' }: { url: string; cuerpo: Record<string, unknown>; metodo?: string; inicial?: string; boton?: string }) {
  const [texto, setTexto] = useState(inicial);
  const r = useRouter();
  return (
    <form className="mt-2 flex gap-2" onSubmit={async (e) => {
      e.preventDefault();
      const res = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cuerpo, respuesta: texto }) });
      if (res.ok) r.refresh();
    }}>
      <input className="campo" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe la respuesta" />
      <button className="boton boton-primario text-sm">{boton}</button>
    </form>
  );
}
