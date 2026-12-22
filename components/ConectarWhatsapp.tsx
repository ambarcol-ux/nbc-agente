'use client';
import Script from 'next/script';
import FaltaMeta from '@/components/FaltaMeta';
import { useEffect, useRef, useState } from 'react';

type FB = { init: (o: object) => void; login: (cb: (r: { authResponse?: { code?: string } }) => void, o: object) => void };
declare global { interface Window { FB?: FB; fbAsyncInit?: () => void } }

const APP = process.env.NEXT_PUBLIC_META_APP_ID, CONFIG = process.env.NEXT_PUBLIC_META_CONFIG_ID;
const CONFIGURADO = !!APP && !!CONFIG;

/** Botón de registro integrado de Meta (Embedded Signup). */
export default function ConectarWhatsapp({ negocioId, numero }: { negocioId: string; numero: string | null }) {
  const [listo, setListo] = useState(false);
  const [coexistencia, setCoexistencia] = useState(true);
  const [estado, setEstado] = useState(numero ? `Conectado: ${numero}` : '');
  const sesion = useRef<{ waba_id?: string; phone_number_id?: string }>({});

  useEffect(() => {
    const iniciar = () => {
      window.FB!.init({ appId: APP, autoLogAppEvents: true, xfbml: true, version: process.env.NEXT_PUBLIC_META_GRAPH_VERSION || 'v26.0' });
      setListo(true);
    };
    // Si el SDK ya estaba cargado (se llegó desde otra página del panel), Meta no vuelve a llamar a fbAsyncInit
    if (CONFIGURADO) { if (window.FB) iniciar(); else window.fbAsyncInit = iniciar; }
    const oir = (e: MessageEvent) => {
      if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(e.origin)) return;
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (d?.type === 'WA_EMBEDDED_SIGNUP' && String(d.event).startsWith('FINISH')) sesion.current = d.data;
        if (d?.type === 'WA_EMBEDDED_SIGNUP' && d.event === 'CANCEL') setEstado('Se canceló la conexión. Puedes intentarlo de nuevo.');
      } catch { /* mensajes que no son del registro */ }
    };
    window.addEventListener('message', oir);
    return () => window.removeEventListener('message', oir);
  }, []);

  async function terminar(code?: string) {
    if (!code) { setEstado('No se completó la autorización.'); return; }
    await new Promise((ok) => setTimeout(ok, 800)); // espera el evento con los ids
    const { waba_id, phone_number_id } = sesion.current;
    // Con coexistencia Meta solo devuelve la cuenta (waba_id): el número lo busca el servidor
    if (!waba_id) { setEstado('Meta no devolvió el número. Escríbenos a soporte.'); return; }
    setEstado('Terminando la conexión…');
    const res = await fetch('/api/whatsapp/conectar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, code, waba_id, phone_number_id, coexistencia }) });
    const j = await res.json();
    setEstado(res.ok ? `¡Listo! WhatsApp conectado: ${j.numero}` : `No se pudo conectar: ${j.error}`);
  }

  function conectar() {
    setEstado('Abriendo Meta… Si no ves la ventana, permite las ventanas emergentes de esta página.');
    try {
      // El SDK de Meta rechaza funciones async como respuesta: por eso terminar() va aparte
      window.FB!.login((r) => { terminar(r.authResponse?.code).catch(() => setEstado('Se cortó la conexión. Intenta de nuevo.')); }, {
        config_id: CONFIG, response_type: 'code', override_default_response_type: true,
        extras: { setup: {}, sessionInfoVersion: '3', ...(coexistencia ? { featureType: 'whatsapp_business_app_onboarding' } : {}) },
      });
    } catch (e) { console.error('[meta]', e); setEstado('No se pudo abrir la ventana de Meta. Recarga la página e intenta de nuevo.'); }
  }

  return (
    <div className="tarjeta max-w-2xl p-6">
      {CONFIGURADO && <Script src="https://connect.facebook.net/es_LA/sdk.js" strategy="afterInteractive" onError={() => setEstado('No se pudo cargar Meta. Si usas un bloqueador de anuncios, desactívalo en esta página y recarga.')} />}
      <h2 className="text-2xl">Conecta tu WhatsApp oficial</h2>
      <p className="mt-2 text-sm text-suave">Con un botón autorizas tu número ante Meta. Es la conexión oficial (API de WhatsApp Cloud), sin riesgo de bloqueo. Tarda unos 5 minutos.</p>
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={coexistencia} onChange={(e) => setCoexistencia(e.target.checked)} className="mt-1" />
        <span>Quiero seguir usando la app de WhatsApp Business en mi celular con el mismo número (coexistencia). Si tu número no lo permite, Meta te lo dirá y lo conectamos solo a la plataforma.</span>
      </label>
      {!CONFIGURADO && <FaltaMeta />}
      <button disabled={!listo} onClick={conectar} className="boton boton-primario mt-5">{listo || !CONFIGURADO ? 'Conectar WhatsApp' : 'Cargando…'}</button>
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
