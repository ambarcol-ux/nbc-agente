'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { CATEGORIAS_PLANTILLA, conEjemplos, errorPlantilla, ESTADOS_PLANTILLA, IDIOMAS_PLANTILLA, nombrePlantilla, PLANTILLAS_LISTAS, variablesDe, type CategoriaPlantilla, type IdiomaPlantilla, type NuevaPlantilla as Plantilla } from '@/lib/plantillas';

const VACIA: Plantilla = { nombre: '', categoria: 'UTILITY', idioma: 'es_CO', texto: '', ejemplos: [] };

/** Formulario para crear una plantilla y enviarla a revisión de Meta. */
export default function NuevaPlantilla({ negocioId }: { negocioId: string }) {
  const r = useRouter();
  const area = useRef<HTMLTextAreaElement>(null);
  const [p, setP] = useState<Plantilla>(VACIA);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);
  const vars = variablesDe(p.texto);
  const cambiar = (c: Partial<Plantilla>) => { setP((a) => ({ ...a, ...c })); setAviso(null); };

  function agregarVariable() {
    const t = area.current, v = `{{${(vars.at(-1) ?? 0) + 1}}}`;
    const i = t?.selectionStart ?? p.texto.length, j = t?.selectionEnd ?? i;
    cambiar({ texto: p.texto.slice(0, i) + v + p.texto.slice(j) });
    requestAnimationFrame(() => { t?.focus(); t?.setSelectionRange(i + v.length, i + v.length); });
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const datos = { ...p, nombre: p.nombre.replace(/^_+|_+$/g, '') };
    const falta = errorPlantilla(datos);
    if (falta) return setAviso({ texto: falta, mal: true });
    setOcupado(true); setAviso({ texto: 'Enviando a Meta…' });
    try {
      const res = await fetch('/api/whatsapp/plantillas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, ...datos }) });
      const j = await res.json();
      if (res.ok) {
        setP(VACIA);
        setAviso({ texto: `Plantilla “${datos.nombre}” enviada a Meta. Estado: ${(ESTADOS_PLANTILLA[j.estado]?.nombre ?? j.estado).toLowerCase()}.` });
        r.refresh();
      } else setAviso({ texto: j.error ?? 'Algo falló. Intenta de nuevo.', mal: true });
    } catch { setAviso({ texto: 'Se cortó la conexión. Revisa la lista antes de intentar de nuevo.', mal: true }); }
    setOcupado(false);
  }

  return (
    <form onSubmit={enviar} className="tarjeta grid gap-6 p-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <h2 className="text-xl">Crear plantilla</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-suave">Empezar con:</span>
          {PLANTILLAS_LISTAS.map(({ titulo, ...l }) => <button key={l.nombre} type="button" className="boton boton-linea text-xs" onClick={() => cambiar(l)}>{titulo}</button>)}
        </div>
        <label className="block"><span className="etiqueta">Nombre (minúsculas, números y guion bajo)</span>
          <input required value={p.nombre} onChange={(e) => cambiar({ nombre: nombrePlantilla(e.target.value) })} autoComplete="off" className="campo mt-1" placeholder="recordatorio_pago" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="etiqueta">Categoría</span>
            <select value={p.categoria} onChange={(e) => cambiar({ categoria: e.target.value as CategoriaPlantilla })} className="campo mt-1">{Object.entries(CATEGORIAS_PLANTILLA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <span className="mt-1 block text-xs text-suave">{p.categoria === 'UTILITY' ? 'Avisos sobre algo que el cliente ya tiene: pagos, citas, pedidos.' : 'Promociones, novedades e invitaciones a comprar.'}</span></label>
          <label className="block"><span className="etiqueta">Idioma</span>
            <select value={p.idioma} onChange={(e) => cambiar({ idioma: e.target.value as IdiomaPlantilla })} className="campo mt-1">{Object.entries(IDIOMAS_PLANTILLA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            {p.idioma !== 'es_CO' && <span className="mt-1 block text-xs text-caliente">Los envíos automáticos de la plataforma usan Español (Colombia).</span>}</label>
        </div>
        <div>
          <div className="flex items-end justify-between"><label htmlFor="texto-plantilla" className="etiqueta">Texto del mensaje</label><button type="button" onClick={agregarVariable} className="boton boton-linea text-xs">Agregar variable</button></div>
          <textarea id="texto-plantilla" ref={area} required rows={5} maxLength={1024} value={p.texto} onChange={(e) => cambiar({ texto: e.target.value })} className="campo mt-1" placeholder="Hola {{1}}, te recordamos tu pago de {{2}}. Gracias." />
          <p className="text-right text-xs text-suave">{p.texto.length} de 1.024</p>
        </div>
        {vars.length > 0 && vars.length <= 50 && (
          <fieldset><legend className="etiqueta">Ejemplo de cada variable, con datos inventados</legend>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">{vars.map((v) => (
              <label key={v} className="flex items-center gap-2 text-sm"><span className="shrink-0 text-suave">{`{{${v}}}`}</span>
                <input required maxLength={500} value={p.ejemplos[v - 1] ?? ''} onChange={(e) => { const x = Array.from({ length: Math.max(p.ejemplos.length, v) }, (_, i) => p.ejemplos[i] ?? ''); x[v - 1] = e.target.value; cambiar({ ejemplos: x }); }} className="campo" /></label>))}</div>
          </fieldset>
        )}
        <button disabled={ocupado} className="boton boton-primario">{ocupado ? 'Enviando…' : 'Enviar a Meta'}</button>
        {aviso && <p role="status" className={`text-sm ${aviso.mal ? 'text-caliente' : 'text-primario-oscuro'}`}>{aviso.texto}</p>}
      </div>
      <div><p className="etiqueta mb-1">Así la verá el cliente</p>
        <div className="rounded-2xl bg-burbuja p-4"><p className="rounded-xl bg-tarjeta p-3 text-sm break-words whitespace-pre-line shadow-sm">{p.texto ? conEjemplos(p.texto, p.ejemplos) : <span className="text-suave">Escribe el texto del mensaje.</span>}</p></div>
      </div>
    </form>
  );
}
