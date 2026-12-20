'use client';
import { useEffect, useRef, useState } from 'react';
import { pasosDelPlan, faltantes, avance, ejemplo, type Datos } from '@/lib/formulario';

export default function Formulario({ negocioId, plan, sector, datosIniciales, pasoInicial, enviado }: {
  negocioId: string; plan: string; sector: string; datosIniciales: Datos; pasoInicial: number; enviado: boolean;
}) {
  const pasos = pasosDelPlan(plan);
  const [datos, setDatos] = useState<Datos>(datosIniciales);
  const [i, setI] = useState(Math.min(Math.max(0, pasos.findIndex((p) => p.n === pasoInicial)), pasos.length - 1));
  const [guardado, setGuardado] = useState('');
  const [mensaje, setMensaje] = useState(enviado ? 'Ya enviaste el formulario. Puedes seguir mejorando la información cuando quieras.' : '');
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paso = pasos[i];

  // Guarda el avance solo, un segundo después de escribir
  useEffect(() => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(async () => {
      const r = await fetch('/api/formulario', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, datos, paso: paso.n }) });
      setGuardado(r.ok ? 'Avance guardado' : 'No se pudo guardar');
    }, 1000);
  }, [datos, paso.n, negocioId]);

  const falta = faltantes(datos, plan);
  async function subirArchivo(f: File) {
    const fd = new FormData(); fd.set('negocio_id', negocioId); fd.set('archivo', f); fd.set('titulo', 'Catálogo del formulario');
    setMensaje('Leyendo tu catálogo…');
    const r = await fetch('/api/conocimiento', { method: 'POST', body: fd });
    const j = await r.json();
    setMensaje(r.ok ? `Leímos tu catálogo: ${j.preguntas} preguntas quedaron para revisar en "Lo que sabe el agente".` : j.error);
    if (r.ok) setDatos({ ...datos, archivo_catalogo: f.name });
  }
  async function enviar() {
    const r = await fetch('/api/formulario', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId }) });
    const j = await r.json();
    setMensaje(r.ok ? '¡Recibido! Nuestro equipo técnico ya lo está revisando. Te avisamos por WhatsApp cuando el agente esté listo para probar.' : `${j.error}: ${(j.faltantes ?? []).map((f: { campo: string }) => f.campo).join(', ')}`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <aside>
        <div className="h-2 rounded bg-borde"><div className="h-2 rounded bg-primario" style={{ width: `${avance(datos, plan)}%` }} /></div>
        <p className="mt-1 text-xs text-suave">{avance(datos, plan)} % · {guardado}</p>
        <ol className="mt-4 space-y-1 text-sm">
          {pasos.map((p, k) => {
            const pendiente = falta.some((f) => f.paso === p.n);
            return <li key={p.n}><button onClick={() => setI(k)} className={`w-full rounded-lg px-3 py-2 text-left ${k === i ? 'bg-tarjeta text-texto' : 'text-suave'}`}>{p.n}. {p.titulo} {pendiente ? <span className="text-red-400">•</span> : <span className="text-primario">✓</span>}</button></li>;
          })}
        </ol>
      </aside>
      <section className="tarjeta p-6">
        <p className="text-xs text-primario-oscuro">Paso {paso.n} de {pasos[pasos.length - 1].n}</p>
        <h2 className="text-3xl">{paso.titulo}</h2>
        <p className="text-sm text-suave">{paso.ayuda}</p>
        <div className="mt-6 space-y-5">
          {paso.campos.filter((c) => !c.soloPlanes || c.soloPlanes.includes(plan as 'vende')).map((c) => (
            <label key={c.id} className="block">
              <span className="font-medium">{c.etiqueta}{c.clave && <span className="text-primario"> *</span>}</span>
              <span className="block text-xs text-suave">Ejemplo: {ejemplo(c, sector)}</span>
              {c.tipo === 'opcion' ? (
                <span className="mt-2 flex flex-wrap gap-2">{c.opciones!.map((o) => <button type="button" key={o} onClick={() => setDatos({ ...datos, [c.id]: o })} className={`boton text-sm ${datos[c.id] === o ? 'boton-primario' : 'boton-linea'}`}>{o}</button>)}</span>
              ) : c.tipo === 'archivo' ? (
                <span className="mt-2 block"><input type="file" className="campo" accept="application/pdf,image/*,.csv" onChange={(e) => e.target.files?.[0] && subirArchivo(e.target.files[0])} />{datos[c.id] && <span className="text-xs text-primario-oscuro">Subido: {datos[c.id]}</span>}</span>
              ) : c.tipo === 'largo' || c.tipo === 'lista' ? (
                <textarea className="campo mt-2" rows={c.tipo === 'lista' ? 6 : 3} value={datos[c.id] ?? ''} onChange={(e) => setDatos({ ...datos, [c.id]: e.target.value })} />
              ) : (
                <input className="campo mt-2" value={datos[c.id] ?? ''} onChange={(e) => setDatos({ ...datos, [c.id]: e.target.value })} />
              )}
            </label>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {i > 0 && <button className="boton boton-linea" onClick={() => setI(i - 1)}>Anterior</button>}
          {i < pasos.length - 1 ? <button className="boton boton-primario" onClick={() => setI(i + 1)}>Siguiente</button>
            : <button className="boton boton-primario" onClick={enviar}>Enviar formulario</button>}
          {falta.length > 0 && <span className="text-xs text-suave">Falta: {falta.slice(0, 4).map((f) => f.campo).join(', ')}{falta.length > 4 ? '…' : ''}</span>}
        </div>
        {mensaje && <p className="mt-4 rounded-lg bg-fondo p-3 text-sm text-primario-oscuro">{mensaje}</p>}
      </section>
    </div>
  );
}
