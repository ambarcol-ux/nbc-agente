'use client';
import { useState } from 'react';

const CAMPOS = [
  { id: 'app_id', nombre: 'Identificador de la app', secreto: false },
  { id: 'app_secreto', nombre: 'Clave secreta de la app', secreto: true },
  { id: 'phone_number_id', nombre: 'Identificador del número de teléfono', secreto: false },
  { id: 'waba_id', nombre: 'Identificador de la cuenta de WhatsApp Business', secreto: false },
  { id: 'token', nombre: 'Token permanente (usuario del sistema)', secreto: true },
];

/** Conecta el número con la app de Meta de la misma empresa, sin usar la app de la plataforma. Solo lo ve la agencia. */
export default function AppPropia({ negocioId, webhook, verificacion }: { negocioId: string; webhook: string; verificacion: string }) {
  const [estado, setEstado] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setOcupado(true); setEstado('Conectando…');
    try {
      const r = await fetch('/api/whatsapp/propia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, ...Object.fromEntries(new FormData(form)) }) });
      const j = await r.json();
      setEstado(r.ok ? `¡Listo! WhatsApp conectado: ${j.numero}` : `No se pudo conectar: ${j.error}`);
      if (r.ok) form.reset();
    } catch { setEstado('Se cortó la conexión. Intenta de nuevo.'); }
    setOcupado(false);
  }

  return (
    <details className="tarjeta mt-6 max-w-2xl p-6">
      <summary className="cursor-pointer text-lg font-semibold">Conectar con la app de Meta de esta empresa</summary>
      <p className="mt-3 text-sm text-suave">Para una empresa que tiene su propia app en Meta. Solo lo ve el administrador.</p>
      <h3 className="mt-5 font-semibold">1. Copia esto en Meta, en WhatsApp, Configuración, Webhooks</h3>
      <dl className="mt-2 space-y-2 text-sm">
        <div><dt className="etiqueta">URL de devolución de llamada</dt><dd className="break-all select-all">{webhook}</dd></div>
        <div><dt className="etiqueta">Token de verificación</dt><dd className="break-all select-all">{verificacion}</dd></div>
      </dl>
      <p className="mt-2 text-sm text-suave">Después suscribe el campo messages.</p>
      <h3 className="mt-5 font-semibold">2. Pega aquí los datos de la app</h3>
      <form method="post" onSubmit={enviar} className="mt-3 space-y-4">
        {CAMPOS.map((c) => (
          <label key={c.id} className="block"><span className="etiqueta">{c.nombre}</span><input name={c.id} required type={c.secreto ? 'password' : 'text'} inputMode={c.secreto ? undefined : 'numeric'} autoComplete="off" className="campo mt-1" /></label>
        ))}
        <label className="block"><span className="etiqueta">PIN de verificación en dos pasos (solo si el número ya tenía uno)</span><input name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" className="campo mt-1" /></label>
        <button disabled={ocupado} className="boton boton-primario">Conectar número</button>
        {estado && <p role="status" className="text-sm text-primario-oscuro">{estado}</p>}
      </form>
    </details>
  );
}
