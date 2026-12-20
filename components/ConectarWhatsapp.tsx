'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

type FB = { init: (o: object) => void; login: (cb: (r: { authResponse?: { code?: string } }) => void, o: object) => void };
declare global { interface Window { FB?: FB; fbAsyncInit?: () => void } }

/** Botón de registro integrado de Meta (Embedded Signup). */
export default function ConectarWhatsapp({ negocioId, numero }: { negocioId: string; numero: string | null }) {
  const [listo, setListo] = useState(false);
  const [coexistencia, setCoexistencia] = useState(true);
  const [estado, setEstado] = useState(numero ? `Conectado: ${numero}` : '');
  const sesion = useRef<{ waba_id?: string; phone_number_id?: string }>({});

  useEffect(() => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId: process.env.NEXT_PUBLIC_META_APP_ID, autoLogAppEvents: true, xfbml: true, version: process.env.NEXT_PUBLIC_META_GRAPH_VERSION || 'v26.0' });
      setListo(true);
    };
    const oir = (e: MessageEvent) => {
      if (!e.origin.endsWith('facebook.com')) return;
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (d?.type === 'WA_EMBEDDED_SIGNUP' && String(d.event).startsWith('FINISH')) sesion.current = d.data;
        if (d?.type === 'WA_EMBEDDED_SIGNUP' && d.event === 'CANCEL') setEstado('Se canceló la conexión. Puedes intentarlo de nuevo.');
      } catch { /* mensajes que no son del registro */ }
    };
    window.addEventListener('message', oir);
    return () => window.removeEventListener('message', oir);
  }, []);

  function conectar() {
    setEstado('Abriendo Meta…');
    window.FB!.login(async (r) => {
      const code = r.authResponse?.code;
      if (!code) { setEstado('No se completó la autorización.'); return; }
      await new Promise((ok) => setTimeout(ok, 800)); // espera el evento con los ids
      const { waba_id, phone_number_id } = sesion.current;
      if (!waba_id || !phone_number_id) { setEstado('Meta no devolvió el número. Escríbenos a soporte.'); return; }
      setEstado('Terminando la conexión…');
      const res = await fetch('/api/whatsapp/conectar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, code, waba_id, phone_number_id, coexistencia }) });
      const j = await res.json();
      setEstado(res.ok ? `¡Listo! WhatsApp conectado: ${j.numero}` : `No se pudo conectar: ${j.error}`);
    }, {
      config_id: process.env.NEXT_PUBLIC_META_CONFIG_ID, response_type: 'code', override_default_response_type: true,
      extras: { setup: {}, sessionInfoVersion: '3', ...(coexistencia ? { featureType: 'whatsapp_business_app_onboarding' } : {}) },
    });
  }

  return (
    <div className="tarjeta max-w-2xl p-6">
      <Script src="https://connect.facebook.net/es_LA/sdk.js" strategy="afterInteractive" />
      <h2 className="text-2xl">Conecta tu WhatsApp oficial</h2>
      <p className="mt-2 text-sm text-suave">Con un botón autorizas tu número ante Meta. Es la conexión oficial (API de WhatsApp Cloud), sin riesgo de bloqueo. Tarda unos 5 minutos.</p>
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={coexistencia} onChange={(e) => setCoexistencia(e.target.checked)} className="mt-1" />
        <span>Quiero seguir usando la app de WhatsApp Business en mi celular con el mismo número (coexistencia). Si tu número no lo permite, Meta te lo dirá y lo conectamos solo a la plataforma.</span>
      </label>
      <button disabled={!listo} onClick={conectar} className="boton boton-primario mt-5">{listo ? 'Conectar WhatsApp' : 'Cargando…'}</button>
      {estado && <p className="mt-3 text-sm text-primario-oscuro">{estado}</p>}
      <ol className="mt-6 list-decimal space-y-1 pl-5 text-sm text-suave">
        <li>Entra con el Facebook de quien administra el negocio.</li>
        <li>Elige o crea tu portafolio comercial y tu cuenta de WhatsApp Business.</li>
        <li>Escribe tu número y confirma con el código que te llega.</li>
        <li>Acepta los permisos. Al terminar verás tu número aquí.</li>
      </ol>
    </div>
  );
}
