'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function NuevoTicket({ negocioId, mensajes = true }: { negocioId: string; mensajes?: boolean }) {
  const [ok, setOk] = useState('');
  const r = useRouter();
  return (
    <form className="tarjeta space-y-3 p-5" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const res = await fetch('/api/soporte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, asunto: f.get('asunto'), detalle: f.get('detalle'), critica: f.get('critica') === 'on' }) });
      setOk(res.ok ? 'Recibido. Te respondemos por WhatsApp.' : 'No se pudo enviar');
      if (res.ok) { (e.target as HTMLFormElement).reset(); r.refresh(); }
    }}>
      <h2 className="text-2xl">Nueva solicitud</h2>
      <input name="asunto" required className="campo" placeholder="¿En qué te ayudamos?" />
      <textarea name="detalle" rows={3} className="campo" placeholder="Cuéntanos el detalle" />
      <label className="flex gap-2 text-sm"><input type="checkbox" name="critica" /> {mensajes ? 'El agente dejó de responder' : 'No puedo usar el sistema'}</label>
      <button className="boton boton-primario">Enviar</button>{ok && <span className="ml-3 text-sm text-primario-oscuro">{ok}</span>}
    </form>
  );
}
