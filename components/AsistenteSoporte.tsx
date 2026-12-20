'use client';
import { useState } from 'react';

type T = { rol: 'usuario' | 'soporte'; texto: string };

/** Chat con el soporte de primer nivel. Si hace falta una persona, deja el ticket creado. */
export default function AsistenteSoporte({ negocioId }: { negocioId: string }) {
  const [hist, setHist] = useState<T[]>([{ rol: 'soporte', texto: '¡Hola! Soy el asistente de soporte. Cuéntame qué pasa y te ayudo; si hace falta, dejo la solicitud lista para el equipo técnico.' }]);
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim() || cargando) return;
    const nuevo: T[] = [...hist, { rol: 'usuario', texto: texto.trim() }];
    setHist(nuevo); setTexto(''); setCargando(true);
    const r = await fetch('/api/soporte/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, historial: nuevo.slice(1) }) });
    const j = await r.json().catch(() => ({ respuesta: 'No se pudo conectar.' }));
    setHist([...nuevo, { rol: 'soporte', texto: j.respuesta + (j.ticket ? `\n\n✅ Dejé tu solicitud al equipo técnico${j.critica ? ' como crítica (máximo 2 horas hábiles)' : ''}.` : '') }]);
    setCargando(false);
  }

  return (
    <div className="tarjeta flex h-[28rem] flex-col p-4">
      <h2 className="text-xl">Asistente de soporte</h2>
      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
        {hist.map((t, i) => <p key={i} className={`whitespace-pre-wrap rounded-xl px-3 py-2 ${t.rol === 'usuario' ? 'ml-8 bg-primario-suave' : 'mr-8 border border-borde'}`}>{t.texto}</p>)}
        {cargando && <p className="text-suave">Escribiendo…</p>}
      </div>
      <form onSubmit={enviar} className="mt-3 flex gap-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: el agente no está respondiendo" className="campo" />
        <button className="boton boton-primario" disabled={cargando}>Enviar</button>
      </form>
    </div>
  );
}
