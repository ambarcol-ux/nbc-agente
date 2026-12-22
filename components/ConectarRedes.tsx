'use client';
import Script from 'next/script';
import FaltaMeta from '@/components/FaltaMeta';
import { useEffect, useState } from 'react';

type FBR = { init: (o: object) => void; login: (cb: (r: { authResponse?: { accessToken?: string } }) => void, o: object) => void };

const APP = process.env.NEXT_PUBLIC_META_APP_ID;

/** Conecta la página de Facebook (Messenger) y la cuenta de Instagram profesional enlazada. */
export default function ConectarRedes({ negocioId, actual }: { negocioId: string; actual: string | null }) {
  const [listo, setListo] = useState(false);
  const [estado, setEstado] = useState(actual ?? '');
  const [token, setToken] = useState('');
  const [paginas, setPaginas] = useState<{ id: string; nombre: string; instagram: string | null }[]>([]);

  useEffect(() => {
    if (!APP) return;
    const fb = () => (window as unknown as { FB?: FBR }).FB;
    const iniciar = () => { fb()!.init({ appId: APP, xfbml: false, version: process.env.NEXT_PUBLIC_META_GRAPH_VERSION || 'v26.0' }); setListo(true); };
    if (fb()) iniciar(); else (window as unknown as { fbAsyncInit: () => void }).fbAsyncInit = iniciar;
  }, []);

  async function enviar(t: string, page_id?: string) {
    setEstado('Conectando…');
    const r = await fetch('/api/meta/conectar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, token: t, page_id }) });
    const j = await r.json();
    if (j.elegir) { setPaginas(j.elegir); setEstado('Elige la página del negocio:'); return; }
    setPaginas([]);
    setEstado(r.ok ? `¡Listo! Messenger: ${j.pagina}${j.instagram ? ` · Instagram: @${j.instagram}` : ' · (esta página no tiene Instagram profesional enlazado)'}` : `No se pudo conectar: ${j.error}`);
  }

  function conectar() {
    (window as unknown as { FB: FBR }).FB.login((r) => {
      const t = r.authResponse?.accessToken;
      if (!t) { setEstado('No se completó la autorización.'); return; }
      setToken(t); enviar(t);
    }, { scope: 'pages_show_list,pages_messaging,pages_manage_metadata,instagram_basic,instagram_manage_messages,business_management' });
  }

  return (
    <div className="tarjeta p-6">
      {APP && <Script src="https://connect.facebook.net/es_LA/sdk.js" strategy="afterInteractive" onError={() => setEstado('No se pudo cargar Meta. Si usas un bloqueador de anuncios, desactívalo en esta página y recarga.')} />}
      <h2 className="text-2xl">Instagram y Messenger</h2>
      <p className="mt-2 text-sm text-suave">El mismo agente responde los mensajes directos de tu Instagram y de tu página de Facebook. Tu Instagram debe ser profesional y estar enlazado a la página.</p>
      {!APP && <FaltaMeta />}
      <button disabled={!listo} onClick={conectar} className="boton boton-primario mt-4">{listo || !APP ? 'Conectar Instagram y Messenger' : 'Cargando…'}</button>
      {estado && <p className="mt-3 text-sm text-primario-oscuro">{estado}</p>}
      {paginas.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{paginas.map((p) => <button key={p.id} className="boton boton-linea text-sm" onClick={() => enviar(token, p.id)}>{p.nombre}{p.instagram ? ` · @${p.instagram}` : ''}</button>)}</div>}
    </div>
  );
}
