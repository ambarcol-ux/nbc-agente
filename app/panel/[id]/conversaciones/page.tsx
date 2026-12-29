import { exigeMensajes } from '@/lib/guardia';
import Link from 'next/link';
import { usuario } from '@/lib/supabase';
import Accion from '@/components/Accion';
import Responder from '@/components/Responder';
import Icono from '@/components/Icono';
import ChatsEnVivo from '@/components/ChatsEnVivo';
import ListaMensajes from '@/components/ListaMensajes';
import { consultaContactos, huella } from '@/lib/chats';

const TEMP: Record<string, { nombre: string; color: string; texto: string }> = {
  frio: { nombre: 'Frío', color: 'bg-frio', texto: 'text-blue-600' },
  tibio: { nombre: 'Tibio', color: 'bg-tibio', texto: 'text-amber-600' },
  caliente: { nombre: 'Caliente', color: 'bg-caliente', texto: 'text-red-600' },
};
const ETAPAS = ['nuevo', 'conversando', 'interesado', 'negociando', 'ganado', 'perdido'];
const CANAL: Record<string, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger', tiktok: 'TikTok' };
const AVATAR = ['bg-indigo-100 text-indigo-700', 'bg-sky-100 text-sky-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-700', 'bg-rose-100 text-rose-700', 'bg-violet-100 text-violet-700'];

const nombreDe = (k: { nombre: string | null; wa_id: string; canal: string | null }) => k.nombre ?? ((k.canal ?? 'whatsapp') === 'whatsapp' ? '+' + k.wa_id : `Cliente de ${CANAL[k.canal!]}`);
const iniciales = (s: string) => s.replace(/[+@]/g, '').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const colorAvatar = (id: string) => AVATAR[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length];
const hora = (f: string) => {
  const d = new Date(f), hoy = new Date();
  return d.toDateString() === hoy.toDateString()
    ? d.toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short' });
};

function Avatar({ id, nombre, grande }: { id: string; nombre: string; grande?: boolean }) {
  return <span className={`grid shrink-0 place-items-center rounded-full font-semibold ${colorAvatar(id)} ${grande ? 'h-14 w-14 text-lg' : 'h-10 w-10 text-sm'}`}>{iniciales(nombre)}</span>;
}

export default async function Conversaciones({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string; t?: string; e?: string; q?: string; v?: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const { c, t, e, q: busca, v } = await searchParams;
  const sb = await usuario();
  const { data: todos } = await consultaContactos(sb, id, { t, e });
  const contactos = (todos ?? []).filter((k) => !busca || `${k.nombre ?? ''} ${k.wa_id}`.toLowerCase().includes(busca.toLowerCase()));
  const { data: negIa } = await sb.from('negocios').select('ia_modo').eq('id', id).maybeSingle();
  const iaModo = (negIa?.ia_modo ?? 'automatico') as string;
  const sel = c ? (await sb.from('contactos').select('*').eq('id', c).eq('negocio_id', id).single()).data : null;
  const [{ data: recientes }, { data: ventas }] = sel
    ? await Promise.all([
        sb.from('mensajes').select('id, direccion, autor, tipo, texto, created_at').eq('contacto_id', sel.id).order('created_at', { ascending: false }).limit(300),
        sb.from('ventas').select('valor, por, created_at').eq('contacto_id', sel.id),
      ])
    : [{ data: null }, { data: null }];
  const msgs = [...(recientes ?? [])].reverse(); // los 300 últimos, del más viejo al más nuevo
  const ultimo = (recientes?.[0]?.id ?? null) as string | null;
  const consulta = new URLSearchParams(Object.entries({ negocio_id: id, c, t, e }).filter(([, x]) => x) as [string, string][]).toString();
  const enlace = (extra: Record<string, string | undefined>) => '?' + new URLSearchParams(Object.entries({ t, e, c, q: busca, v, ...extra }).filter(([, x]) => x) as [string, string][]).toString();
  const filtro = (activo: boolean) => `rounded-full px-2.5 py-1 text-xs font-medium ${activo ? 'bg-primario text-white' : 'bg-fondo text-suave hover:text-texto'}`;
  const totalVentas = (ventas ?? []).reduce((s, x) => s + Number(x.valor), 0);

  return (
    <div className="tarjeta grid overflow-hidden lg:h-[calc(100vh-9rem)] lg:grid-cols-[320px_1fr]">
      <ChatsEnVivo consulta={consulta} huella={huella(todos, sel, ultimo)} />
      <aside className="flex min-h-0 flex-col border-b border-borde lg:border-b-0 lg:border-r">
        <div className="space-y-3 border-b border-borde p-4">
          <div className="flex items-center justify-between"><h1 className="text-lg">Clientes</h1><span className="text-xs text-suave">{contactos.length}</span></div>
          <form className="flex items-center gap-2 rounded-xl border border-borde bg-fondo px-3 py-2 text-sm">
            <Icono n="buscar" className="h-4 w-4 text-suave" />
            {t && <input type="hidden" name="t" value={t} />}{e && <input type="hidden" name="e" value={e} />}
            <input name="q" defaultValue={busca} placeholder="Buscar clientes" className="w-full bg-transparent outline-none placeholder:text-suave" />
          </form>
          <div className="flex flex-wrap gap-1">
            <Link href={enlace({ t: undefined })} className={filtro(!t)}>Todos</Link>
            {Object.entries(TEMP).map(([k, x]) => <Link key={k} href={enlace({ t: t === k ? undefined : k })} className={`${filtro(t === k)} inline-flex items-center gap-1`}><span className={`punto ${x.color}`} />{x.nombre}</Link>)}
          </div>
          <div className="flex flex-wrap gap-1">
            {ETAPAS.map((k) => <Link key={k} href={enlace({ e: e === k ? undefined : k })} className={`${filtro(e === k)} capitalize`}>{k}</Link>)}
          </div>
        </div>
        <ul className="max-h-96 flex-1 overflow-y-auto lg:max-h-none">
          {contactos.map((k) => (
            <li key={k.id}>
              <Link href={enlace({ c: k.id })} className={`flex items-center gap-3 border-l-2 px-4 py-3 hover:bg-fondo ${k.id === c ? 'border-primario bg-primario-suave/50' : 'border-transparent'}`}>
                <Avatar id={k.id} nombre={nombreDe(k)} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{nombreDe(k)}</span>{k.ultimo_mensaje_at && <span className="shrink-0 text-[11px] text-suave">{hora(k.ultimo_mensaje_at)}</span>}</p>
                  <p className="flex items-center gap-1.5 truncate text-xs text-suave"><span className={`punto ${TEMP[k.temperatura].color}`} /><span className="capitalize">{k.etapa}</span>{k.en_humano && <span className="text-primario-oscuro">· con una persona</span>}{k.origen === 'anuncio' && <span>· anuncio</span>}</p>
                </div>
              </Link>
            </li>
          ))}
          {!contactos.length && <p className="p-4 text-sm text-suave">{busca || t || e ? 'Ningún cliente coincide con el filtro.' : 'Aún no hay clientes. Aparecen aquí desde la primera conversación.'}</p>}
        </ul>
      </aside>

      <section className="flex min-h-0 flex-col">
        {!sel ? (
          <div className="grid flex-1 place-items-center p-10 text-center text-suave"><div><Icono n="chats" className="mx-auto h-10 w-10" /><p className="mt-2">Elige un cliente para ver la conversación.</p></div></div>
        ) : (
          <>
            <div className="border-b border-borde px-5 pt-5">
              <div className="flex flex-wrap items-center gap-4">
                <Avatar id={sel.id} nombre={nombreDe(sel)} grande />
                <div className="mr-auto min-w-0">
                  <p className="truncate font-serif text-xl">{nombreDe(sel)}</p>
                  <p className="text-sm text-suave">{(sel.canal ?? 'whatsapp') === 'whatsapp' ? `+${sel.wa_id} · WhatsApp` : CANAL[sel.canal]}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sel.en_humano
                    ? <Accion url="/api/conversacion" cuerpo={{ negocio_id: id, contacto_id: sel.id, accion: 'devolver' }} clase="boton boton-linea text-sm !border-amber-300 !bg-amber-50 !text-amber-800"><span className="punto bg-tibio" />IA pausada · Reanudar</Accion>
                    : <Accion url="/api/conversacion" cuerpo={{ negocio_id: id, contacto_id: sel.id, accion: 'tomar' }} clase="boton boton-linea text-sm !border-emerald-300 !bg-emerald-50 !text-emerald-800"><span className="punto bg-exito" />IA activa · Pausar</Accion>}
                  <Accion url="/api/conversacion" cuerpo={{ negocio_id: id, contacto_id: sel.id, accion: 'venta', valor: Number(sel.valor_venta ?? 0) }} clase="boton boton-primario text-sm">Marcar venta</Accion>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Dato titulo="Temperatura"><span className={`inline-flex items-center gap-1.5 font-semibold ${TEMP[sel.temperatura].texto}`}><span className={`punto ${TEMP[sel.temperatura].color}`} />{TEMP[sel.temperatura].nombre}</span></Dato>
                <Dato titulo="Etapa"><span className="font-semibold capitalize">{sel.etapa}</span></Dato>
                <Dato titulo="Origen"><span className="font-semibold">{sel.origen === 'anuncio' ? 'Anuncio' : 'Orgánico'}</span>{sel.anuncio_titulo && <span className="block truncate text-xs text-suave">{sel.anuncio_titulo}</span>}</Dato>
                <Dato titulo="Compras"><span className="font-semibold">{totalVentas ? '$' + totalVentas.toLocaleString('es-CO') : '—'}</span>{!!ventas?.length && <span className="block text-xs text-suave">{ventas.length} {ventas.length === 1 ? 'venta' : 'ventas'}</span>}</Dato>
              </div>
              <nav className="mt-4 flex gap-5 text-sm">
                {[['', 'Conversación'], ['datos', 'Datos y notas']].map(([k, nombre]) => <Link key={k} href={enlace({ v: k || undefined })} className={`border-b-2 pb-2.5 ${(v ?? '') === k ? 'border-primario font-semibold text-texto' : 'border-transparent text-suave hover:text-texto'}`}>{nombre}</Link>)}
              </nav>
            </div>
            {v === 'datos' ? (
              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
                <dl className="grid gap-3 sm:grid-cols-2">
                  {(sel.canal ?? 'whatsapp') === 'whatsapp' ? <Fila n="WhatsApp" v={'+' + sel.wa_id} /> : <Fila n="Canal" v={CANAL[sel.canal]} />}
                  <Fila n="Cliente desde" v={new Date(sel.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })} />
                  <Fila n="Autorizó sus datos (Ley 1581)" v={sel.consentimiento_at ? new Date(sel.consentimiento_at).toLocaleDateString('es-CO') : 'Todavía no'} />
                  <Fila n="Atiende" v={sel.en_humano ? `Una persona${sel.motivo_humano ? ` · ${sel.motivo_humano}` : ''}` : 'El agente'} />
                  {sel.fecha_cita && <Fila n="Próxima cita" v={new Date(sel.fecha_cita).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })} />}
                </dl>
                <div><p className="etiqueta mb-1">Notas que tomó el agente</p><p className="whitespace-pre-wrap rounded-xl bg-fondo p-4">{sel.notas || 'Sin notas todavía.'}</p></div>
              </div>
            ) : (
              <>
                <ListaMensajes key={sel.id} ultimo={ultimo}>
                  {msgs.map((m) => (
                    <div key={m.id} className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 ${m.direccion === 'entrante' ? 'rounded-tl-sm bg-tarjeta shadow-sm' : 'ml-auto rounded-tr-sm bg-primario text-white'}`}>
                      {m.tipo === 'audio' && <span className="mr-1">🎤</span>}{m.texto?.replace(/^\[aviso_\w+\] /, '')}
                      <span className={`mt-1 block text-right text-[10px] ${m.direccion === 'entrante' ? 'text-suave' : 'text-white/70'}`}>{m.autor === 'agente' ? 'Agente' : m.autor === 'humano' ? 'Tu equipo' : m.autor === 'cliente' ? '' : m.autor} {hora(m.created_at)}</span>
                    </div>
                  ))}
                </ListaMensajes>
                <div className="border-t border-borde p-3"><p className="mb-2 text-xs text-suave">{iaModo === 'apagado' ? 'La IA está apagada en todo el negocio.' : sel.en_humano ? 'La IA no contesta sola en este chat: deja sugerencias y tú decides.' : iaModo === 'sugerir' ? 'Modo solo sugerencias: la IA prepara la respuesta y tú la envías.' : 'La IA contesta sola en este chat. Si escribes tú, se pausa.'}</p>
                  <Responder key={sel.id} negocioId={id} contactoId={sel.id} sugerencia={iaModo === 'apagado' ? null : sel.ia_sugerencia} iaDisponible={iaModo !== 'apagado'} /></div>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <div className="rounded-xl border border-borde p-3 text-sm"><p className="mb-0.5 text-xs text-suave">{titulo}</p>{children}</div>;
}
function Fila({ n, v }: { n: string; v: string }) {
  return <div className="rounded-xl border border-borde p-3"><dt className="text-xs text-suave">{n}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>;
}
