'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function Subir({ negocioId }: { negocioId: string }) {
  const [estado, setEstado] = useState('');
  const r = useRouter();
  return (
    <form className="tarjeta space-y-3 p-5" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget); f.set('negocio_id', negocioId);
      setEstado('Leyendo… puede tardar un minuto.');
      const res = await fetch('/api/conocimiento', { method: 'POST', body: f });
      const j = await res.json();
      setEstado(res.ok ? `Listo: salieron ${j.preguntas} preguntas para revisar abajo.` : j.error);
      if (res.ok) { (e.target as HTMLFormElement).reset(); r.refresh(); }
    }}>
      <h2 className="text-2xl">Agregar información</h2>
      <p className="text-sm text-suave">Sube un PDF, Excel (como CSV) o foto, pega el enlace de tu página o escribe el texto. Lo leemos y lo convertimos en preguntas y respuestas que solo revisas.</p>
      <input className="campo" name="titulo" placeholder="Título, por ejemplo: Menú 2027" />
      <input className="campo" type="file" name="archivo" accept="application/pdf,image/*,.csv,.txt" />
      <input className="campo" name="url" placeholder="https://tupagina.com/productos" />
      <textarea className="campo" name="texto" rows={3} placeholder="O escribe aquí la información" />
      <button className="boton boton-primario">Subir y leer</button>
      {estado && <p className="text-sm text-primario-oscuro">{estado}</p>}
    </form>
  );
}
