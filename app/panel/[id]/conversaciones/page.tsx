import Link from 'next/link';
import { usuario } from '@/lib/supabase';
import Accion from '@/components/Accion';
import Responder from '@/components/Responder';

const TEMP: Record<string, string> = { frio: '🔵 Frío', tibio: '🟡 Tibio', caliente: '🔴 Caliente' };
const ETAPAS = ['nuevo', 'conversando', 'interesado', 'negociando', 'ganado', 'perdido'];

export default async function Conversaciones({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string; t?: string; e?: string }> }) {
  const { id } = await params;
  const { c, t, e } = await searchParams;
  const sb = await usuario();
  let q = sb.from('contactos').select('id, nombre, wa_id, temperatura, etapa, en_humano, origen, anuncio_titulo, ultimo_mensaje_at').eq('negocio_id', id).order('ultimo_mensaje_at', { ascending: false, nullsFirst: false }).limit(200);
  if (t) q = q.eq('temperatura', t);
  if (e) q = q.eq('etapa', e);
  const { data: contactos } = await q;
  const sel = c ? (await sb.from('contactos').select('*').eq('id', c).eq('negocio_id', id).single()).data : null;
  const { data: msgs } = sel ? await sb.from('mensajes').select('direccion, autor, tipo, texto, created_at').eq('contacto_id', sel.id).order('created_at').limit(300) : { data: null };
  const enlace = (extra: Record<string, string | undefined>) => '?' + new URLSearchParams(Object.entries({ t, e, c, ...extra }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <aside>
        <div className="flex flex-wrap gap-1 text-xs">
          <Link href={enlace({ t: undefined })} className={`chip ${!t ? 'bg-oro text-black' : ''}`}>Todos</Link>
          {Object.entries(TEMP).map(([k, v]) => <Link key={k} href={enlace({ t: k })} className={`chip ${t === k ? 'bg-oro text-black' : ''}`}>{v}</Link>)}
        </div>
        <div className="mt-2 flex flex-wrap gap-1 text-xs">
          {ETAPAS.map((k) => <Link key={k} href={enlace({ e: e === k ? undefined : k })} className={`chip ${e === k ? 'bg-oro text-black' : ''}`}>{k}</Link>)}
        </div>
        <ul className="mt-4 space-y-2">
          {contactos?.map((k) => (
            <li key={k.id}><Link href={enlace({ c: k.id })} className={`tarjeta block p-3 ${k.id === c ? 'border-oro' : ''}`}>
              <p className="flex justify-between"><span>{k.nombre ?? '+' + k.wa_id}</span><span className="text-xs">{TEMP[k.temperatura]}</span></p>
              <p className="text-xs text-suave">{k.etapa}{k.en_humano ? ' · con una persona' : ''}{k.origen === 'anuncio' ? ` · anuncio: ${k.anuncio_titulo ?? ''}` : ''}</p>
            </Link></li>
          ))}
          {!contactos?.length && <p className="text-sm text-suave">Aún no hay clientes. Aparecen aquí desde la primera conversación.</p>}
        </ul>
      </aside>
      <section>
        {!sel ? <p className="text-suave">Elige un cliente para ver la conversación.</p> : (
          <div className="tarjeta flex h-[75vh] flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-borde p-4">
              <div className="mr-auto"><p className="font-medium">{sel.nombre ?? '+' + sel.wa_id}</p><p className="text-xs text-suave">+{sel.wa_id} · {TEMP[sel.temperatura]} · {sel.etapa}{sel.motivo_humano ? ` · ${sel.motivo_humano}` : ''}</p></div>
              {sel.en_humano
                ? <Accion url="/api/conversacion" cuerpo={{ negocio_id: id, contacto_id: sel.id, accion: 'devolver' }}>Devolver al agente</Accion>
                : <Accion url="/api/conversacion" cuerpo={{ negocio_id: id, contacto_id: sel.id, accion: 'tomar' }}>Tomar la conversación</Accion>}
              <Accion url="/api/conversacion" cuerpo={{ negocio_id: id, contacto_id: sel.id, accion: 'venta', valor: Number(sel.valor_venta ?? 0) }} clase="boton boton-oro text-sm">Marcar venta</Accion>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-4 text-sm">
              {msgs?.map((m, i) => (
                <div key={i} className={`max-w-[80%] rounded-2xl p-3 ${m.direccion === 'entrante' ? 'bg-[#221d18]' : 'ml-auto bg-[#3a3024]'}`}>
                  {m.tipo === 'audio' && <span className="mr-1">🎤</span>}{m.texto}
                  <span className="mt-1 block text-right text-[10px] text-suave">{m.autor} · {new Date(m.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-borde p-3"><Responder negocioId={id} contactoId={sel.id} /></div>
          </div>
        )}
      </section>
    </div>
  );
}
