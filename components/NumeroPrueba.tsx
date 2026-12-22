'use client';
import { useState } from 'react';

/** Conecta el número de prueba de Meta en una empresa de prueba. Solo lo ve la agencia. */
export default function NumeroPrueba({ negocioId }: { negocioId: string }) {
  const [estado, setEstado] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setOcupado(true); setEstado('Conectando…');
    try {
      const r = await fetch('/api/whatsapp/prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, ...Object.fromEntries(new FormData(form)) }) });
      const j = await r.json();
      setEstado(r.ok ? `Número de prueba conectado: ${j.numero}` : `No se pudo conectar: ${j.error}`);
      if (r.ok) form.reset();
    } catch { setEstado('Se cortó la conexión. Intenta de nuevo.'); }
    setOcupado(false);
  }

  return (
    <form onSubmit={enviar} className="tarjeta mt-6 max-w-2xl space-y-4 p-6">
      <h2 className="text-2xl">Número de prueba de Meta</h2>
      <p className="text-sm text-suave">Copia estos datos de tu app en Meta, en WhatsApp, Configuración de la API. El token vence pronto: cuando pase, genera otro y vuelve a guardarlo aquí.</p>
      <label className="block"><span className="etiqueta">Identificador del número de teléfono</span><input name="phone_number_id" required inputMode="numeric" autoComplete="off" className="campo mt-1" /></label>
      <label className="block"><span className="etiqueta">Identificador de la cuenta de WhatsApp Business</span><input name="waba_id" required inputMode="numeric" autoComplete="off" className="campo mt-1" /></label>
      <label className="block"><span className="etiqueta">Token de acceso temporal</span><input name="token" type="password" required autoComplete="off" className="campo mt-1" /></label>
      <button disabled={ocupado} className="boton boton-primario">Conectar número de prueba</button>
      {estado && <p role="status" className="text-sm text-primario-oscuro">{estado}</p>}
    </form>
  );
}
