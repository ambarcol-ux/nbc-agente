'use client';
import { useEffect, useRef, useState } from 'react';

type T = { rol: 'jefe' | 'asistente'; texto: string };

/** Chat para preguntar por lotes, ventas, pagos y vendedores. Solo consulta, no cambia nada. */
export default function AsistenteJefe({ negocioId, preguntas }: { negocioId: string; preguntas: string[] }) {
  const [hist, setHist] = useState<T[]>([]);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ block: 'nearest' }); }, [hist, cargando, error]);

  async function preguntar(t: string) {
    const pregunta = t.trim();
    if (!pregunta || cargando) return;
    const nuevo: T[] = [...hist, { rol: 'jefe', texto: pregunta }];
    setHist(nuevo); setTexto(''); setError(''); setCargando(true);
    // Se envían los últimos turnos, empezando siempre por una pregunta
    const envio = nuevo.slice(-11);
    try {
      const r = await fetch('/api/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, historial: envio[0].rol === 'jefe' ? envio : envio.slice(1) }) });
      const j = await r.json() as { respuesta?: string; error?: string };
      if (!r.ok || !j.respuesta) throw new Error(j.error);
      setHist([...nuevo, { rol: 'asistente', texto: j.respuesta }]);
    } catch (e) {
      // La pregunta vuelve a la caja para reintentar sin escribirla otra vez
      setHist(hist); setTexto(pregunta);
      setError((e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError) && e.message) || 'No se pudo conectar. Intenta de nuevo.');
    } finally { setCargando(false); }
  }

  return (
    <div className="tarjeta flex h-[calc(100dvh-15rem)] min-h-[26rem] flex-col p-4">
      <div aria-live="polite" className="flex-1 space-y-2 overflow-y-auto pr-1">
        {!hist.length && <p className="text-suave">Pregúntame como le preguntarías a tu administrador. Por ejemplo:</p>}
        {hist.map((t, i) => <p key={i} className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 ${t.rol === 'jefe' ? 'ml-auto bg-primario-suave' : 'border border-borde'}`}>{t.texto}</p>)}
        {cargando && <p className="text-sm text-suave">Revisando tus datos…</p>}
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <div ref={fin} />
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">{preguntas.map((p) => <button key={p} type="button" disabled={cargando} onClick={() => preguntar(p)} className="chip shrink-0">{p}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); preguntar(texto); }} className="mt-2 flex gap-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} aria-label="Tu pregunta" placeholder="Escribe tu pregunta" className="campo" />
        <button className="boton boton-primario" disabled={cargando || !texto.trim()}>Preguntar</button>
      </form>
    </div>
  );
}
