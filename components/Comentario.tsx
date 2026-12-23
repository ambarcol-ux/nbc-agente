'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Modo = 'responder' | 'privado';

/** Botones y caja de texto para atender un comentario de Instagram. */
export default function AccionesComentario({ negocioId, id, usuario, oculto, privado }: { negocioId: string; id: string; usuario?: string; oculto: boolean; privado: boolean }) {
  const r = useRouter();
  const [modo, setModo] = useState<Modo | null>(null);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);

  async function llamar(accion: Modo | 'ocultar' | 'mostrar' | 'borrar', listo: string) {
    setOcupado(true); setAviso(null);
    try {
      const res = await fetch('/api/instagram/comentarios', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ negocio_id: negocioId, comentario_id: id, accion, ...(accion === modo ? { texto } : {}), ...(accion === 'privado' ? { usuario } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { setAviso({ texto: listo }); setModo(null); setTexto(''); setConfirmar(false); r.refresh(); }
      else setAviso({ texto: j.error ?? 'Algo falló. Intenta de nuevo.', mal: true });
    } catch { setAviso({ texto: 'Se cortó la conexión. Recarga la página antes de repetirlo.', mal: true }); }
    setOcupado(false);
  }
  const abrir = (m: Modo) => { setModo(modo === m ? null : m); setTexto(''); setAviso(null); setConfirmar(false); };
  const b = 'boton boton-linea py-1 text-xs';

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {!oculto && <button type="button" disabled={ocupado} className={b} onClick={() => abrir('responder')}>Responder</button>}
        {privado && <button type="button" disabled={ocupado} className={b} onClick={() => abrir('privado')}>Enviar mensaje privado</button>}
        <button type="button" disabled={ocupado} className={b} onClick={() => (oculto ? llamar('mostrar', 'El comentario ya se ve en Instagram.') : llamar('ocultar', 'Comentario oculto en Instagram.'))}>{oculto ? 'Mostrar' : 'Ocultar'}</button>
        {confirmar
          ? <><button type="button" disabled={ocupado} className={`${b} !text-caliente`} onClick={() => llamar('borrar', 'Comentario borrado.')}>Sí, borrar de Instagram</button><button type="button" disabled={ocupado} className={b} onClick={() => setConfirmar(false)}>Cancelar</button></>
          : <button type="button" disabled={ocupado} className={b} onClick={() => setConfirmar(true)}>Borrar</button>}
      </div>
      {modo && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); llamar(modo, modo === 'responder' ? 'Respuesta publicada en Instagram.' : 'Mensaje privado enviado. La conversación queda en CRM y chats.'); }}>
          <textarea autoFocus required rows={2} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} className="campo resize-none" aria-label={modo === 'responder' ? 'Respuesta pública' : 'Mensaje privado'}
            placeholder={modo === 'responder' ? 'Respuesta pública, la ven todos…' : 'Mensaje privado, solo lo ve esta persona…'} />
          <button disabled={ocupado} className="boton boton-primario self-end">{ocupado ? 'Enviando…' : modo === 'responder' ? 'Publicar' : 'Enviar'}</button>
        </form>
      )}
      {aviso && <p role="status" className={`text-xs ${aviso.mal ? 'text-caliente' : 'text-primario-oscuro'}`}>{aviso.texto}</p>}
    </div>
  );
}
