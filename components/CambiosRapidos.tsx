'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const CAMPOS = [['catalogo', 'Precios y productos'], ['horarios', 'Horarios'], ['promociones', 'Promociones vigentes'], ['domicilios', 'Domicilios']] as const;

/** El cliente cambia precios, horarios y promociones sin pedir soporte. */
export default function CambiosRapidos({ negocioId, datos, paso }: { negocioId: string; datos: Record<string, string>; paso: number }) {
  const [d, setD] = useState(datos);
  const [ok, setOk] = useState(false);
  const r = useRouter();
  return (
    <form className="tarjeta space-y-3 p-5" onSubmit={async (e) => {
      e.preventDefault();
      const res = await fetch('/api/formulario', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, datos: d, paso }) });
      setOk(res.ok); r.refresh();
    }}>
      <h2 className="text-2xl">Cambios rápidos</h2>
      <p className="text-sm text-suave">El agente usa estos datos desde el siguiente mensaje.</p>
      {CAMPOS.map(([k, n]) => (
        <label key={k} className="block"><span className="etiqueta">{n}</span>
          <textarea className="campo mt-1" rows={k === 'catalogo' ? 5 : 2} value={d[k] ?? ''} onChange={(e) => { setOk(false); setD({ ...d, [k]: e.target.value }); }} /></label>
      ))}
      <button className="boton boton-primario">Guardar cambios</button>{ok && <span className="ml-3 text-sm text-primario-oscuro">Guardado</span>}
    </form>
  );
}
