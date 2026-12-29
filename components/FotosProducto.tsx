'use client';
import { useState, useTransition } from 'react';
import { reducir } from '@/lib/imagen';

type Accion = (dato: string) => Promise<{ error?: string }>;

/** Fotos de un producto: la primera es la principal. */
export default function FotosProducto({ fotos, subir, borrar }: { fotos: string[]; subir: Accion; borrar: Accion }) {
  const [error, setError] = useState('');
  const [ocupado, iniciar] = useTransition();
  const correr = (f: () => Promise<{ error?: string }>) => iniciar(async () => {
    setError('');
    try { const r = await f(); if (r.error) setError(r.error); } catch (e) { setError((e as Error).message || 'No se pudo guardar'); }
  });
  return (
    <div className="mt-2 w-72 space-y-1">
      <div className="flex flex-wrap gap-1.5">{fotos.map((f, i) => (
        <span key={f} className="relative"><img src={f} alt={`Foto ${i + 1}`} className="h-16 w-14 rounded-lg object-cover" />
          <button type="button" disabled={ocupado} onClick={() => correr(() => borrar(f))} aria-label={`Quitar foto ${i + 1}`} className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-menu text-xs text-white">×</button></span>))}
      </div>
      <label className="boton boton-linea cursor-pointer py-1 text-xs">{ocupado ? 'Guardando…' : 'Agregar foto'}
        <input type="file" accept="image/*" className="hidden" disabled={ocupado} onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ''; if (a) correr(async () => subir(await reducir(a, [[1400, 0.8], [1100, 0.7], [900, 0.6]]))); }} /></label>
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
