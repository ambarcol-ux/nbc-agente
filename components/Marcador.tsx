'use client';
import { useState } from 'react';

type Res = { ok: boolean; motivo?: string; tipo?: 'entrada' | 'salida'; hora?: string; aviso?: string; extra_min?: number; trabajado_min?: number; nombre?: string };
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' });

function ubicar(): Promise<{ lat: number; lng: number; precision: number } | null> {
  return new Promise((ok) => {
    if (!('geolocation' in navigator)) return ok(null);
    // Se pide una sola vez, al tocar el botón (sin seguimiento)
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }), () => ok(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  });
}

/** Pantalla del QR de la sede: el empleado marca con su documento y su PIN. */
export default function Marcador({ codigo }: { codigo: string }) {
  const [cargando, setCargando] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  return (
    <div className="space-y-4">
      {res?.ok ? (
        <div className="tarjeta p-6 text-center">
          <p className="text-sm text-suave">{res.nombre ? `¡Hola, ${res.nombre}!` : ''}</p>
          <p className="mt-1 text-3xl">{res.tipo === 'entrada' ? 'Entrada registrada' : 'Salida registrada'}</p>
          <p className="mt-2 text-4xl font-bold text-primario">{hora(res.hora!)}</p>
          {res.tipo === 'salida' && res.trabajado_min != null && <p className="mt-2 text-sm">Trabajaste {Math.floor(res.trabajado_min / 60)} h {res.trabajado_min % 60} min{res.extra_min ? `. Quedan ${res.extra_min} min extra para que tu jefe los apruebe` : ''}.</p>}
          {res.aviso && <p className="mt-3 rounded-lg bg-primario-suave p-2 text-sm text-primario-oscuro">{res.aviso}. Tu administrador lo revisará.</p>}
          <p className="mt-3 text-xs text-suave">La hora la pone el sistema, no el celular.</p>
          <button className="boton boton-linea mt-4" onClick={() => setRes(null)}>Listo</button>
        </div>
      ) : (
        <form className="tarjeta space-y-3 p-6" onSubmit={async (e) => {
          e.preventDefault(); setCargando(true); setRes(null);
          const f = new FormData(e.currentTarget), doc = String(f.get('documento') ?? ''), pin = String(f.get('pin') ?? '');
          const pos = await ubicar();
          const r = await fetch('/api/marcar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, documento: doc, pin, pos }) }).then((x) => x.json()).catch(() => ({ ok: false, motivo: 'Sin conexión. Intenta de nuevo' }));
          if (r.ok) localStorage.setItem('nbc_doc', doc);
          setRes(r); setCargando(false);
        }}>
          <label className="block"><span className="etiqueta">Tu número de documento</span><input name="documento" ref={(el) => { if (el && !el.value) el.value = localStorage.getItem('nbc_doc') ?? ''; }} inputMode="numeric" autoComplete="off" required className="campo mt-1 text-lg" /></label>
          <label className="block"><span className="etiqueta">Tu PIN</span><input name="pin" type="password" inputMode="numeric" required className="campo mt-1 text-lg" /></label>
          <button disabled={cargando} className="boton boton-primario w-full py-4 text-lg">{cargando ? 'Ubicando y registrando…' : 'Registrar entrada o salida'}</button>
          <p className="text-xs text-suave">Al marcar, el celular pide tu ubicación una sola vez para confirmar que estás en la sede. No se hace seguimiento.</p>
          {res && !res.ok && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{res.motivo}</p>}
        </form>
      )}
    </div>
  );
}
