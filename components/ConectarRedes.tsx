'use client';
import Script from 'next/script';
import FaltaMeta from '@/components/FaltaMeta';
import Link from 'next/link';
import { useEffect, useState } from 'react';

type FBR = { init: (o: object) => void; login: (cb: (r: { authResponse?: { accessToken?: string } }) => void, o: object) => void };

const APP = process.env.NEXT_PUBLIC_META_APP_ID;

/** Conecta la página de Facebook (Messenger) y la cuenta de Instagram profesional enlazada. */
export default function ConectarRedes({ negocioId, actual }: { negocioId: string; actual: string | null }) {
  const [listo, setListo] = useState(false);
  const [estado, setEstado] = useState(actual ?? '');
  const [token, setToken] = useState('');
  const [comentarios, setComentarios] = useState(!!actual?.includes('Instagram'));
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
    if (r.ok) setComentarios(!!j.instagram);
    setEstado(r.ok ? `¡Listo! Messenger: ${j.pagina}${j.instagram ? ` · Instagram: @${j.instagram}` : ' · (esta página no tiene Instagram profesional enlazado)'}${j.faltan?.length ? `. Faltó autorizar: ${j.faltan.join(', ')}. Vuelve a conectar y deja activados todos los permisos.` : ''}` : `No se pudo conectar: ${j.error}`);
  }

  function conectar() {
    (window as unknown as { FB: FBR }).FB.login((r) => {
      const t = r.authResponse?.accessToken;
      if (!t) { setEstado('No se completó la autorización.'); return; }
      setToken(t); enviar(t);
    }, { scope: 'pages_show_list,pages_messaging,pages_manage_metadata,pages_read_engagement,instagram_basic,instagram_manage_messages,instagram_manage_comments,business_management' });
  }

  return (
    <div className="tarjeta p-6">
      {APP && <Script src="https://connect.facebook.net/es_LA/sdk.js" strategy="afterInteractive" onError={() => setEstado('No se pudo cargar Meta. Si usas un bloqueador de anuncios, desactívalo en esta página y recarga.')} />}
      <h2 className="text-2xl">Instagram y Messenger</h2>
      <p className="mt-2 text-sm text-suave">El mismo agente responde los mensajes directos de tu Instagram y de tu página de Facebook. Tu Instagram debe ser profesional y estar enlazado a la página.</p>
      <p className="mt-2 text-sm text-suave">En la ventana de Facebook elige tu negocio, tu página y tu Instagram, y deja activados todos los permisos, también el de administrar los activos del negocio. Sin ellos no llegan los mensajes ni los comentarios.</p>
      {!APP && <FaltaMeta />}
      <button disabled={!listo} onClick={conectar} className="boton boton-primario mt-4">{listo || !APP ? 'Conectar Instagram y Messenger' : 'Cargando…'}</button>
      {estado && <p className="mt-3 text-sm text-primario-oscuro">{estado}</p>}
      {comentarios && !paginas.length && <Link href={`/panel/${negocioId}/comentarios`} className="mt-3 inline-block text-sm underline">Ver comentarios de Instagram</Link>}
      {paginas.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{paginas.map((p) => <button key={p.id} className="boton boton-linea text-sm" onClick={() => enviar(token, p.id)}>{p.nombre}{p.instagram ? ` · @${p.instagram}` : ''}</button>)}</div>}
    </div>
  );
}
