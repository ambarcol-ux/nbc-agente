'use client';
import { MARCA } from '@/lib/marca';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Ajustes = { ia_modo: 'automatico' | 'sugerir' | 'apagado'; ia_reactivar_horas: number | null; ia_modelo: 'rapido' | 'avanzado'; ia_aprender_solo: boolean; ia_instrucciones: string | null };

const MODOS = [
  { v: 'automatico', t: 'Automática', d: 'La IA contesta sola en los chats activos.' },
  { v: 'sugerir', t: 'Solo sugerencias', d: 'La IA prepara la respuesta y tu equipo decide si la envía.' },
  { v: 'apagado', t: 'Apagada', d: 'La IA no contesta ni sugiere. Todo lo atiende tu equipo.' },
] as const;

async function enviar(negocioId: string, cuerpo: Record<string, unknown>) {
  const r = await fetch('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, ...cuerpo }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? 'No se pudo guardar');
}

export default function AjustesIA({ negocioId, inicial, puedeEditar }: { negocioId: string; inicial: Ajustes; puedeEditar: boolean }) {
  const [a, setA] = useState(inicial);
  const [estado, setEstado] = useState<{ ok?: string; error?: string }>({});
  const r = useRouter();
  const guardar = async (cambio: Partial<Ajustes>) => {
    const antes = a; setA({ ...a, ...cambio }); setEstado({});
    try { await enviar(negocioId, { accion: 'ajustes', ...cambio }); setEstado({ ok: 'Guardado' }); r.refresh(); }
    catch (e) { setA(antes); setEstado({ error: (e as Error).message }); }
  };
  const des = !puedeEditar;
  return (
    <div className="space-y-6">
      <section className="tarjeta p-5">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-lg">Respuesta de la IA</h2><p className="text-sm text-suave">Aplica a todos los chats de WhatsApp, Instagram y Messenger.</p></div>
          <span className={`chip ${a.ia_modo === 'automatico' ? '!bg-emerald-50 !text-emerald-700' : a.ia_modo === 'sugerir' ? '!bg-amber-50 !text-amber-700' : '!bg-red-50 !text-red-700'}`}>
            <span className={`punto ${a.ia_modo === 'automatico' ? 'bg-exito' : a.ia_modo === 'sugerir' ? 'bg-tibio' : 'bg-caliente'}`} />{MODOS.find((m) => m.v === a.ia_modo)?.t}
          </span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {MODOS.map((m) => (
            <button key={m.v} disabled={des} onClick={() => guardar({ ia_modo: m.v })}
              className={`rounded-xl border p-4 text-left transition ${a.ia_modo === m.v ? 'border-primario bg-primario-suave' : 'border-borde hover:bg-fondo'} disabled:opacity-60`}>
              <p className="font-semibold">{m.t}</p><p className="mt-1 text-xs text-suave">{m.d}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="tarjeta grid gap-5 p-5 md:grid-cols-2">
        <div>
          <h3 className="text-base">Cuando una persona toma un chat</h3>
          <p className="mt-1 text-sm text-suave">La IA se pausa en ese chat. Puede volver sola si tu equipo no escribe en un tiempo.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <select disabled={des} className="campo !w-auto" value={a.ia_reactivar_horas ?? ''} onChange={(e) => guardar({ ia_reactivar_horas: e.target.value ? Number(e.target.value) : null })}>
              <option value="">No volver sola</option>
              {[1, 2, 4, 8, 12, 24, 48, 72].map((h) => <option key={h} value={h}>Volver después de {h} {h === 1 ? 'hora' : 'horas'}</option>)}
            </select>
          </div>
        </div>
        <div>
          <h3 className="text-base">Modelo de IA</h3>
          <p className="mt-1 text-sm text-suave">El rápido sirve para casi todo. El avanzado razona mejor ventas complejas y cuesta unas 20 veces más.</p>
          <div className="mt-3 flex rounded-xl border border-borde bg-fondo p-1 text-sm">
            {(['rapido', 'avanzado'] as const).map((m) => <button key={m} disabled={des} onClick={() => guardar({ ia_modelo: m })} className={`flex-1 rounded-lg px-3 py-1.5 ${a.ia_modelo === m ? 'bg-tarjeta font-semibold shadow-sm' : 'text-suave'}`}>{m === 'rapido' ? 'Rápido (Haiku)' : 'Avanzado (Sonnet)'}</button>)}
          </div>
        </div>
        <label className="flex items-start gap-3 md:col-span-2">
          <input type="checkbox" disabled={des} className="mt-1 h-4 w-4 accent-[var(--primario)]" checked={a.ia_aprender_solo} onChange={(e) => guardar({ ia_aprender_solo: e.target.checked })} />
          <span><b>Aprende sola cada día</b><span className="block text-sm text-suave">Cada mañana lee los chats que atendió tu equipo y te propone preguntas frecuentes nuevas. No las usa hasta que las apruebes en &quot;Lo que sabe el agente&quot;.</span></span>
        </label>
      </section>

      <section className="tarjeta p-5">
        <h3 className="text-base">Reglas propias de tu negocio</h3>
        <p className="mt-1 text-sm text-suave">Tono, lo que nunca debe decir, cuándo pasar a una persona. Se suman a {MARCA.textos.metodologia}.</p>
        <form onSubmit={(e) => { e.preventDefault(); guardar({ ia_instrucciones: String(new FormData(e.currentTarget).get('reglas') ?? '') }); }}>
          <textarea name="reglas" disabled={des} defaultValue={a.ia_instrucciones ?? ''} rows={5} maxLength={4000} className="campo mt-3" placeholder={'Ejemplo:\n- Tutea al cliente y usa máximo un emoji por mensaje.\n- Nunca ofrezcas descuentos de más del 10 %.\n- Si preguntan por pedidos al por mayor, pasa con una persona.'} />
          {puedeEditar && <button className="boton boton-primario mt-3">Guardar reglas</button>}
        </form>
      </section>
      {!puedeEditar && <p className="text-sm text-suave">Solo el dueño del negocio puede cambiar estos ajustes.</p>}
      {estado.ok && <p className="text-sm text-exito">{estado.ok}</p>}
      {estado.error && <p className="text-sm text-red-600">{estado.error}</p>}
    </div>
  );
}

export function ClaveAnthropic({ negocioId, fin, sinSaldo, puedeEditar }: { negocioId: string; fin: string | null; sinSaldo: boolean; puedeEditar: boolean }) {
  const [clave, setClave] = useState('');
  const [cargando, setCargando] = useState(false);
  const [estado, setEstado] = useState<{ ok?: string; error?: string }>({});
  const r = useRouter();
  const accion = async (cuerpo: Record<string, unknown>, ok: string) => {
    setCargando(true); setEstado({});
    try { await enviar(negocioId, cuerpo); setEstado({ ok }); setClave(''); r.refresh(); } catch (e) { setEstado({ error: (e as Error).message }); }
    setCargando(false);
  };
  return (
    <section className="tarjeta p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base">Clave de Anthropic (Claude)</h3>
        {fin ? <span className={`chip ${sinSaldo ? '!bg-red-50 !text-red-700' : '!bg-emerald-50 !text-emerald-700'}`}><span className={`punto ${sinSaldo ? 'bg-caliente' : 'bg-exito'}`} />{sinSaldo ? 'Revisar clave o saldo' : 'Clave propia activa'}</span> : <span className="chip !bg-amber-50 !text-amber-700"><span className="punto bg-tibio" />Falta la clave</span>}
      </div>
      <p className="mt-1 text-sm text-suave">
        {fin ? <>La IA usa tu cuenta de Anthropic (clave terminada en <b className="font-mono">…{fin}</b>). El consumo se cobra a tu cuenta, no a tu plan.</>
          : <>Pon la clave de la cuenta de Anthropic de tu empresa para encender la IA. Sin ella la IA no contesta, pero el CRM y los demás módulos funcionan normal.</>}
      </p>
      {sinSaldo && <p className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">La IA dejó de responder porque Anthropic rechazó la clave o la cuenta no tiene saldo. Recarga en console.anthropic.com o pon una clave nueva.</p>}
      {puedeEditar && (
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); accion({ accion: 'clave', clave }, 'Clave probada y guardada. Desde ya la IA usa tu cuenta.'); }}>
          <input type="password" autoComplete="off" className="campo flex-1 font-mono" placeholder="sk-ant-…" value={clave} onChange={(e) => setClave(e.target.value)} />
          <button className="boton boton-primario" disabled={cargando || !clave}>{cargando ? 'Probando…' : fin ? 'Cambiar clave' : 'Probar y guardar'}</button>
          {fin && <button type="button" className="boton boton-linea" disabled={cargando} onClick={() => accion({ accion: 'quitar_clave' }, 'Clave quitada. La IA no contesta hasta que pongas otra.')}>Quitar clave</button>}
        </form>
      )}
      <p className="mt-2 text-xs text-suave">La guardamos cifrada y nunca se vuelve a mostrar completa. Créala en console.anthropic.com → API Keys.</p>
      {estado.ok && <p className="mt-2 text-sm text-exito">{estado.ok}</p>}
      {estado.error && <p className="mt-2 text-sm text-red-600">{estado.error}</p>}
    </section>
  );
}

export function EnsenarIA({ negocioId, chat }: { negocioId: string; chat: { id: string; rol: string; texto: string; guardado: string | null }[] }) {
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const r = useRouter();
  return (
    <section className="tarjeta flex flex-col p-5">
      <h3 className="text-base">Enseñarle a la IA</h3>
      <p className="mt-1 text-sm text-suave">Cuéntale algo nuevo (&quot;desde enero el domicilio vale $6.000&quot;) o pregúntale qué sabe. Lo nuevo queda guardado en lo que sabe el agente.</p>
      <div className="mt-3 max-h-80 min-h-32 space-y-2 overflow-y-auto rounded-xl bg-fondo p-3 text-sm">
        {chat.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 ${m.rol === 'dueno' ? 'ml-auto bg-primario text-white' : 'bg-tarjeta shadow-sm'}`}>
            {m.texto}{m.guardado && <span className="mt-1 block text-[11px] font-semibold text-exito">✓ Guardado: {m.guardado}</span>}
          </div>
        ))}
        {!chat.length && <p className="text-suave">Escribe tu primera pregunta o lo que quieres que aprenda.</p>}
        {cargando && <p className="text-suave">La IA está pensando…</p>}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); if (!texto.trim()) return; setCargando(true); setError('');
        const res = await fetch('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, accion: 'ensenar', texto }) });
        const j = await res.json(); setCargando(false);
        if (!res.ok) setError(j.error); else { setTexto(''); r.refresh(); }
      }}>
        <input className="campo" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe aquí…" />
        <button className="boton boton-primario" disabled={cargando}>Enviar</button>
      </form>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </section>
  );
}
