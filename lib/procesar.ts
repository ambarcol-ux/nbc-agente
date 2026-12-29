// Procesa cada mensaje que llega por WhatsApp, Instagram, Messenger o TikTok:
// CRM, autorización de datos (Ley 1581), voz, agente, agenda, enlace de pago y alertas.
import { admin } from './supabase';
import * as wa from './whatsapp';
import { canalMeta, canalTiktok, canalWhatsapp, nombrePerfil, type Canal, type TipoCanal } from './canales';
import { leerAviso, type Aviso } from './tiktok';
import { cuentaTiktok } from './tiktok-cuenta';
import { ErrorVoz, hayRespuestaConVoz, textoAVoz, vozATexto, VOZ_FALLIDA, VOZ_SIN_AUTORIZAR } from './voz';
import { contextoAgente, responder, type Turno } from './agente';
import { PLANES, conMensajes, type Plan } from './planes';
import { costoUsd } from './consumo-ia';
import { problemaDeClave } from './claude';
import { libres, reservar, textoCorto, textoHora, type Agenda } from './agenda';
import { modulosDe } from './modulos';
import { registrarReferido, detectarCodigo } from './aliados';
import { crearEnlace, referencia, type Pasarela } from './pagos';

export const AVISO_VERSION = '2027-01';

/** Mensaje entrante ya normalizado, venga del canal que venga. */
export type Entrante = {
  canal: TipoCanal; de: string; id: string; tipo: 'texto' | 'audio' | 'imagen' | 'documento';
  texto: string; boton?: string; perfil?: string; mediaId?: string;
  referral?: { anuncio_id?: string; titulo?: string; ctwa_clid?: string };
  buscarPerfil?: () => Promise<string | undefined>; // Instagram y Messenger no mandan el nombre con el mensaje
  audio?: () => Promise<{ datos: ArrayBuffer; mime: string }>;
};

const CAMPOS = 'id, nombre, plan, agencia_id, agente_activo, wa_token, phone_number_id, page_token, fb_page_id, ig_id, humano_whatsapp, humano_nombre, aviso_privacidad, razon_social, responsable_datos, pausado_por_cartera, google_refresh_token, google_calendario, agenda, pasarela, pasarela_llave, ia_modo, ia_reactivar_horas, ia_sin_saldo_at';
type Negocio = {
  id: string; nombre: string; plan: string; agente_activo: boolean; wa_token: string | null; phone_number_id: string | null; page_token: string | null;
  humano_whatsapp: string | null; humano_nombre: string | null; aviso_privacidad: string | null; razon_social: string | null; responsable_datos: string | null;
  pausado_por_cartera: boolean; google_refresh_token: string | null; google_calendario: string | null; agenda: Agenda; pasarela: Pasarela | null; pasarela_llave: string | null;
  ia_modo: 'automatico' | 'sugerir' | 'apagado'; ia_reactivar_horas: number | null; ia_sin_saldo_at: string | null;
};
type SB = ReturnType<typeof admin>;

// ---------- WhatsApp Cloud API ----------
type MensajeWa = {
  id: string; from: string; timestamp: string; type: string;
  text?: { body: string };
  audio?: { id: string; mime_type?: string };
  image?: { id: string; caption?: string };
  document?: { id: string; caption?: string; filename?: string };
  interactive?: { button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
  button?: { payload: string; text: string };
  referral?: { source_id?: string; source_type?: string; headline?: string; ctwa_clid?: string };
};

export async function procesarCambio(valor: { metadata?: { phone_number_id: string }; contacts?: { profile?: { name?: string }; wa_id: string }[]; messages?: MensajeWa[] }) {
  if (!valor.messages?.length || !valor.metadata) return;
  const sb = admin();
  const { data: negocio } = await sb.from('negocios').select(CAMPOS).eq('phone_number_id', valor.metadata.phone_number_id).maybeSingle<Negocio>();
  if (negocio && !conMensajes(negocio.plan)) return; // plan "Solo módulos"
  if (!negocio?.wa_token) { console.warn('[webhook] mensaje de un número sin empresa conectada', valor.metadata.phone_number_id); return; }
  const canal = canalWhatsapp(negocio.phone_number_id!, negocio.wa_token);
  const token = negocio.wa_token;
  await sb.from('negocios').update({ ultimo_mensaje_at: new Date().toISOString() }).eq('id', negocio.id);
  for (const m of valor.messages) {
    const resp = m.interactive?.button_reply ?? m.interactive?.list_reply;
    const e: Entrante = {
      canal: 'whatsapp', de: m.from, id: m.id, perfil: valor.contacts?.find((c) => c.wa_id === m.from)?.profile?.name,
      tipo: m.type === 'audio' ? 'audio' : m.type === 'image' ? 'imagen' : m.type === 'document' ? 'documento' : 'texto',
      texto: m.text?.body ?? resp?.title ?? m.button?.text ?? m.image?.caption ?? m.document?.caption ?? '',
      boton: resp?.id ?? m.button?.payload, mediaId: m.audio?.id ?? m.image?.id ?? m.document?.id,
      referral: m.referral ? { anuncio_id: m.referral.source_id, titulo: m.referral.headline, ctwa_clid: m.referral.ctwa_clid } : undefined,
      audio: m.audio ? () => wa.descargarMedia(token, m.audio!.id) : undefined,
    };
    if (e.tipo === 'imagen' && !e.texto) e.texto = '(envió una imagen)';
    if (e.tipo === 'documento' && !e.texto) e.texto = `(envió un documento ${m.document?.filename ?? ''})`;
    await procesarEntrante(sb, negocio, canal, e).catch((err) => console.error('[mensaje]', negocio.id, err));
  }
}

// ---------- Instagram y Messenger (Messenger Platform) ----------
type EventoMeta = {
  sender: { id: string }; recipient: { id: string }; timestamp: number;
  message?: { mid: string; text?: string; is_echo?: boolean; is_deleted?: boolean; quick_reply?: { payload: string }; attachments?: { type: string; payload?: { url?: string } }[] };
  postback?: { mid?: string; title: string; payload: string };
  referral?: { ad_id?: string; ads_context_data?: { ad_title?: string } };
};

export async function procesarMeta(objeto: 'page' | 'instagram', entrada: { id: string; messaging?: EventoMeta[] }) {
  if (!entrada.messaging?.length) return;
  const sb = admin();
  const tipo: TipoCanal = objeto === 'instagram' ? 'instagram' : 'messenger';
  const { data: negocio } = await sb.from('negocios').select(CAMPOS).eq(tipo === 'instagram' ? 'ig_id' : 'fb_page_id', entrada.id).maybeSingle<Negocio>();
  if (!negocio?.page_token || !conMensajes(negocio.plan)) return;
  const canal = canalMeta(tipo, negocio.page_token);
  for (const ev of entrada.messaging) {
    const msg = ev.message;
    if (msg?.is_echo || ev.sender.id === entrada.id) continue;
    if (!msg && !ev.postback) continue;
    // El cliente anuló el envío: Meta exige borrar también la copia del panel
    if (msg?.is_deleted) {
      const { error } = await sb.from('mensajes').update({ texto: '(el cliente eliminó este mensaje)', media_id: null }).eq('negocio_id', negocio.id).eq('wa_message_id', msg.mid);
      if (error) console.error('[meta] no se borró un mensaje anulado', negocio.id, error.message);
      continue;
    }
    const adj = msg?.attachments?.[0];
    const ref = ev.referral ?? (msg as { referral?: EventoMeta['referral'] } | undefined)?.referral;
    const e: Entrante = {
      canal: tipo, de: ev.sender.id, id: msg?.mid ?? ev.postback?.mid ?? `${ev.sender.id}-${ev.timestamp}`,
      tipo: adj?.type === 'audio' ? 'audio' : adj?.type === 'image' ? 'imagen' : adj?.type === 'file' ? 'documento' : 'texto',
      buscarPerfil: () => nombrePerfil(tipo, ev.sender.id, negocio.page_token!),
      texto: msg?.text ?? ev.postback?.title ?? '', boton: msg?.quick_reply?.payload ?? ev.postback?.payload,
      referral: ref?.ad_id ? { anuncio_id: ref.ad_id, titulo: ref.ads_context_data?.ad_title } : undefined,
      audio: adj?.type === 'audio' && adj.payload?.url ? async () => {
        const r = await fetch(adj.payload!.url!); return { datos: await r.arrayBuffer(), mime: r.headers.get('content-type') ?? 'audio/mp4' };
      } : undefined,
    };
    if (e.tipo === 'imagen' && !e.texto) e.texto = '(envió una imagen)';
    if (e.tipo === 'documento' && !e.texto) e.texto = '(envió un archivo)';
    await procesarEntrante(sb, negocio, canal, e).catch((err) => console.error('[meta]', negocio.id, err));
  }
}

// ---------- TikTok (Business Messaging API) ----------
export async function procesarTiktok(aviso: Aviso) {
  const m = leerAviso(aviso);
  if (!m) return;
  const sb = admin();
  const { data: cuenta } = await sb.from('tiktok_cuentas').select('negocio_id').eq('business_id', m.businessId).maybeSingle();
  if (!cuenta) { console.warn('[tiktok] mensaje de una cuenta sin empresa conectada'); return; }
  const { data: negocio } = await sb.from('negocios').select(CAMPOS).eq('id', cuenta.negocio_id).maybeSingle<Negocio>();
  if (!negocio || !conMensajes(negocio.plan)) return;
  // Alguien del negocio contestó desde la app de TikTok: queda en el chat y la IA se pausa, como al escribir desde el panel
  if (m.propio) {
    const { data: c } = await sb.from('contactos').select('id').eq('negocio_id', negocio.id).eq('canal', 'tiktok').eq('wa_id', m.conversacion).maybeSingle();
    if (!c) return;
    const { error } = await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: c.id, direccion: 'saliente', autor: 'humano', tipo: m.tipo, texto: m.texto, wa_message_id: m.id });
    if (!error) await sb.from('contactos').update({ en_humano: true, motivo_humano: 'Le contestaron desde la app de TikTok', ia_pausada_at: new Date().toISOString(), ia_sugerencia: null }).eq('id', c.id);
    return;
  }
  // Sin acceso el mensaje igual queda en el chat: solo falla la respuesta
  let acceso = '';
  try { acceso = (await cuentaTiktok(sb, negocio.id))?.acceso ?? ''; }
  catch (e) {
    console.error('[tiktok] sin acceso', negocio.id, (e as Error).message);
    const { count } = await sb.from('alertas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocio.id).eq('tipo', 'tiktok_desconectado').eq('atendida', false);
    if (!count) await alertar(sb, negocio, 'tiktok_desconectado', 'TikTok dejó de dar acceso a tu cuenta y los mensajes no se están respondiendo. Vuelve a conectarla en Integraciones.');
  }
  await procesarEntrante(sb, negocio, canalTiktok(m.businessId, acceso), { canal: 'tiktok', de: m.conversacion, id: m.id, tipo: m.tipo, texto: m.texto, boton: m.boton, perfil: m.perfil, mediaId: m.mediaId });
}

// ---------- Flujo común ----------
async function procesarEntrante(sb: SB, negocio: Negocio, canal: Canal, m: Entrante) {
  // 1. Contacto en el CRM (con el anuncio que lo trajo, si viene de uno)
  let { data: contacto } = await sb.from('contactos').select('*').eq('negocio_id', negocio.id).eq('canal', m.canal).eq('wa_id', m.de).maybeSingle();
  const nuevo = !contacto;
  if (!contacto) {
    const perfil = m.perfil ?? await m.buscarPerfil?.();
    const { data } = await sb.from('contactos').insert({
      negocio_id: negocio.id, canal: m.canal, wa_id: m.de, nombre: perfil ?? null,
      origen: m.referral ? 'anuncio' : 'organico', anuncio_id: m.referral?.anuncio_id ?? null, anuncio_titulo: m.referral?.titulo ?? null, ctwa_clid: m.referral?.ctwa_clid ?? null,
    }).select('*').single();
    contacto = data;
    await sb.from('consumo').insert({ negocio_id: negocio.id, tipo: 'conversacion', cantidad: 1 });
  }
  if (!contacto) return;

  // 2. El mensaje queda en el chat. Las notas de voz se pasan a texto después, y solo si el cliente ya autorizó sus datos:
  // el audio sale a un tercero (Groq), y así un reintento de Meta tampoco lo cobra dos veces
  let texto = m.tipo === 'audio' && m.audio ? (contacto.consentimiento_at ? VOZ_FALLIDA : VOZ_SIN_AUTORIZAR) : m.texto;
  const { error: dup } = await sb.from('mensajes').insert({
    negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'entrante', autor: 'cliente', tipo: m.tipo, texto, media_id: m.mediaId ?? null, wa_message_id: m.id,
  });
  if (dup) return; // Meta reintenta el webhook: ya lo procesamos
  await sb.from('contactos').update({ ultimo_mensaje_at: new Date().toISOString(), ...(contacto.etapa === 'nuevo' ? { etapa: 'conversando' } : {}) }).eq('id', contacto.id);
  await canal.leido?.(m.id).catch(() => {});
  if (contacto.consentimiento_at && m.tipo === 'audio' && m.audio) texto = await pasarATexto(sb, negocio.id, m.id, m.audio);

  const decir = (t: string, autor = 'agente') => enviar(sb, canal, negocio.id, contacto!.id, m.de, t, autor);

  // 3. Autorización de datos (Ley 1581) antes de tratar sus datos
  const boton = m.boton;
  if (!contacto.consentimiento_at) {
    if (boton === 'ley1581_si' || boton === 'ley1581_no') {
      const acepta = boton === 'ley1581_si';
      await sb.from('consentimientos').insert({ negocio_id: negocio.id, contacto_id: contacto.id, aviso_version: AVISO_VERSION, aceptado: acepta, tipo: 'tratamiento', evidencia: `Botón: ${texto} (${m.id})` });
      if (!acepta) {
        await decir('Entendido, no guardaremos tus datos. Si quieres que te atienda una persona, escribe "asesor".', 'sistema');
        await sb.from('contactos').update({ en_humano: true, motivo_humano: 'No autorizó el tratamiento de datos' }).eq('id', contacto.id);
        return;
      }
      await sb.from('contactos').update({ consentimiento_at: new Date().toISOString() }).eq('id', contacto.id);
      await pasarPendientes(sb, negocio.id, contacto.id, canal);
      // Autorización comercial aparte, opcional y sin preseleccionar (Ley 1581). En TikTok no se pregunta: no permite campañas
      if (m.canal !== 'tiktok') {
        const pregunta = '¿También quieres recibir promociones y novedades por este medio? Puedes cambiarlo cuando quieras.';
        const idc = await canal.botones(m.de, pregunta, [{ id: 'comercial_si', titulo: 'Sí, quiero' }, { id: 'comercial_no', titulo: 'No, gracias' }]).catch(() => undefined);
        await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'saliente', autor: 'sistema', texto: '[aviso_comercial] ' + pregunta, wa_message_id: idc ?? null });
      }
    } else {
      const aviso = negocio.aviso_privacidad || `¡Hola! Gracias por escribir a ${negocio.nombre}. Para atenderte, ${negocio.razon_social ?? negocio.nombre} tratará tus datos según su política de privacidad (Ley 1581 de 2012), solo para responderte y darte información de nuestros productos. Puedes conocerlos, actualizarlos o pedir que los borremos escribiendo a ${negocio.responsable_datos ?? 'nuestro responsable de datos'}. ¿Nos autorizas?`;
      if (nuevo || !(await yaPreguntoAviso(sb, contacto.id))) {
        const id = await canal.botones(m.de, aviso, [{ id: 'ley1581_si', titulo: 'Sí, autorizo' }, { id: 'ley1581_no', titulo: 'No autorizo' }]);
        await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'saliente', autor: 'sistema', texto: '[aviso_privacidad] ' + aviso, wa_message_id: id ?? null });
      }
      return;
    }
  }

  if (boton === 'comercial_si' || boton === 'comercial_no' || boton === 'baja') {
    const si = boton === 'comercial_si';
    await sb.from('contactos').update({ comercial: si }).eq('id', contacto.id);
    await sb.from('consentimientos').insert({ negocio_id: negocio.id, contacto_id: contacto.id, aviso_version: AVISO_VERSION, aceptado: si, tipo: 'comercial', evidencia: `Botón: ${texto} (${m.id})` });
    if (boton === 'baja') { await decir('Listo, no te enviaremos más promociones. Si necesitas algo, aquí estamos.', 'sistema'); return; }
    if (!si) return;
  }

  // 4. IA apagada, agente sin activar o servicio pausado por cartera: no hace nada
  if (!negocio.agente_activo || negocio.pausado_por_cartera || negocio.ia_modo === 'apagado') return;
  // La IA vuelve sola a un chat pausado si la persona no ha escrito en las horas configuradas (como en el ERP)
  if (contacto.en_humano && negocio.ia_reactivar_horas) {
    const { data: ult } = await sb.from('mensajes').select('created_at').eq('contacto_id', contacto.id).eq('autor', 'humano').order('created_at', { ascending: false }).limit(1).maybeSingle();
    const desde = Math.max(ult ? Date.parse(ult.created_at) : 0, contacto.ia_pausada_at ? Date.parse(contacto.ia_pausada_at) : 0);
    if (desde && Date.now() - desde > negocio.ia_reactivar_horas * 36e5) {
      await sb.from('contactos').update({ en_humano: false, asignado_a: null, motivo_humano: null, ia_pausada_at: null }).eq('id', contacto.id);
      contacto.en_humano = false;
    }
  }
  // Chat pausado o modo "solo sugerencias": la IA prepara la respuesta y la persona decide si la envía
  const soloSugerir = contacto.en_humano || negocio.ia_modo === 'sugerir';
  if (soloSugerir && boton) return;

  const { data: filasMod } = await sb.from('negocio_modulos').select('modulo, activo').eq('negocio_id', negocio.id);
  const modulos = modulosDe(negocio.plan as Plan, filasMod ?? []);

  // Aliados: si el cliente escribe el código de un aliado, queda como su referido
  if (modulos.has('aliados') && texto && !contacto.aliado_id) {
    // El código suele venir en el primer mensaje, antes de autorizar los datos: se busca también en los anteriores
    const { data: previos } = await sb.from('mensajes').select('texto').eq('contacto_id', contacto.id).eq('direccion', 'entrante').order('created_at', { ascending: false }).limit(5);
    const aliado = await detectarCodigo(sb, negocio.id, [texto, ...(previos ?? []).map((x) => x.texto ?? '')].join(' '));
    if (aliado) { await registrarReferido(sb, negocio.id, aliado.id, contacto.id, contacto.nombre ?? m.perfil ?? null); contacto.aliado_id = aliado.id; }
  }

  // 5. Botones de la agenda: el cliente eligió un horario
  if (boton?.startsWith('cita|') && modulos.has('agenda')) {
    const [, iso, servicio] = boton.split('|');
    const inicio = new Date(iso);
    try {
      const libre = await libres(sb, negocio, new Date(inicio.getTime() - 60e3), 1);
      if (!libre.length || Math.abs(libre[0].getTime() - inicio.getTime()) > 60e3) {
        await ofrecerHorarios(sb, negocio, canal, contacto.id, m.de, 'Ese horario se acaba de ocupar 🙈 Estos son los siguientes disponibles:', inicio, servicio);
        return;
      }
      const quien = contacto.nombre ?? m.perfil ?? 'Cliente';
      const { count: previas } = await sb.from('citas').select('id', { count: 'exact', head: true }).eq('contacto_id', contacto.id).neq('estado', 'cancelada');
      const cita = await reservar(sb, negocio, { contacto_id: contacto.id, inicio, servicio, primera_visita: !previas, sede_id: contacto.sede_id ?? null,
        titulo: `${servicio || 'Cita'} · ${quien}`, detalle: `Agendada por el agente en ${m.canal}. Contacto: ${m.canal === 'whatsapp' ? '+' + m.de : m.de}` });
      await sb.from('contactos').update({ fecha_cita: inicio.toISOString(), etapa: 'negociando', temperatura: 'caliente' }).eq('id', contacto.id);
      const sitio = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
      await decir(`¡Listo! Te esperamos el ${textoHora(inicio)}${servicio ? ` para ${servicio}` : ''}. Al llegar muestra este código: ${sitio}/llegada/${cita.codigo_llegada} . Si necesitas cambiarla, escríbeme por aquí.`);
      await alertar(sb, negocio, 'cita', `Nueva cita: ${quien} el ${textoHora(inicio)}${servicio ? ` (${servicio})` : ''}.`);
    } catch (e) {
      console.error('[agenda]', e);
      await decir('No pude confirmar la cita en este momento. Ya le aviso a una persona para que te la confirme.');
      await alertar(sb, negocio, 'humano', `No se pudo agendar la cita de ${contacto.nombre ?? m.de}: ${(e as Error).message.slice(0, 150)}`);
    }
    return;
  }
  if (boton?.startsWith('citamas|') && modulos.has('agenda')) {
    const [, iso, servicio] = boton.split('|');
    await ofrecerHorarios(sb, negocio, canal, contacto.id, m.de, 'Estos son los siguientes horarios disponibles:', new Date(new Date(iso).getTime() + 60e3), servicio);
    return;
  }

  // 6. Respuesta del agente
  const { data: hist } = await sb.from('mensajes').select('autor, texto, created_at').eq('contacto_id', contacto.id)
    .neq('autor', 'sistema').order('created_at', { ascending: false }).limit(30);
  const historial: Turno[] = (hist ?? []).reverse().filter((h) => h.texto).map((h) => ({
    rol: h.autor === 'cliente' ? 'cliente' : 'agente', texto: h.texto!, hora: new Date(h.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
  }));
  let resultado: Awaited<ReturnType<typeof responder>>;
  let ctx: Awaited<ReturnType<typeof contextoAgente>>;
  try { ctx = await contextoAgente(sb, negocio.id, modulos); resultado = await responder(ctx, historial); }
  catch (e) {
    // Sin clave, clave rechazada o cuenta sin saldo: lo resuelve el dueño, se le avisa máximo cada 6 horas
    const clave = problemaDeClave(e);
    if (clave) {
      const avisar = !negocio.ia_sin_saldo_at || Date.now() - Date.parse(negocio.ia_sin_saldo_at) > 6 * 36e5;
      if (avisar) {
        await sb.from('negocios').update({ ia_sin_saldo_at: new Date().toISOString() }).eq('id', negocio.id);
        await alertar(sb, negocio, 'agente_caido', `La IA no está respondiendo a tus clientes. ${clave} Mientras tanto, contéstales desde Conversaciones.`);
      }
    } else await sb.from('alertas').insert({ negocio_id: negocio.id, tipo: 'agente_caido', detalle: `El agente falló: ${(e as Error).message.slice(0, 200)}` });
    return;
  }
  if (negocio.ia_sin_saldo_at) await sb.from('negocios').update({ ia_sin_saldo_at: null }).eq('id', negocio.id);
  if (resultado.uso) {
    await sb.from('consumo').insert([
      { negocio_id: negocio.id, tipo: 'tokens_entrada', cantidad: (resultado.uso.input_tokens ?? 0) + (resultado.uso.cache_read_input_tokens ?? 0) + (resultado.uso.cache_creation_input_tokens ?? 0) },
      { negocio_id: negocio.id, tipo: 'tokens_salida', cantidad: resultado.uso.output_tokens ?? 0 },
      { negocio_id: negocio.id, tipo: 'ia_usd', cantidad: costoUsd(resultado.modelo, resultado.uso) },
    ]);
  }
  const o = resultado.salida;
  if (!o) return;
  let respuesta = o.respuesta.trim();
  // Con Lotes la venta la cierra una persona (separación y promesa): la IA solo deja al cliente listo
  if (modulos.has('lotes') && o.etapa === 'ganado') { o.etapa = 'negociando'; o.atender_persona = true; o.motivo ||= 'Quiere separar o comprar un lote'; }

  const cambios: Record<string, unknown> = {};
  if (o.temperatura) cambios.temperatura = o.temperatura;
  if (o.etapa) cambios.etapa = o.etapa;
  if (o.nombre_cliente && !contacto.nombre) cambios.nombre = o.nombre_cliente;
  if (o.objecion) cambios.notas = [contacto.notas, `Objeción: ${o.objecion}`].filter(Boolean).join('\n');
  if (o.valor_venta > 0) cambios.valor_venta = o.valor_venta;
  if (o.no_contactar) cambios.comercial = false;
  if (Object.keys(cambios).length) await sb.from('contactos').update(cambios).eq('id', contacto.id);
  if (soloSugerir) {
    await sb.from('contactos').update({ ia_sugerencia: respuesta || null, ia_sugerencia_at: new Date().toISOString() }).eq('id', contacto.id);
    if (o.falta_informacion) await sb.from('sin_respuesta').insert({ negocio_id: negocio.id, pregunta: o.falta_informacion, contacto_id: contacto.id });
    return;
  }
  if (o.no_contactar) await sb.from('consentimientos').insert({ negocio_id: negocio.id, contacto_id: contacto.id, aviso_version: AVISO_VERSION, aceptado: false, tipo: 'comercial', evidencia: `Pidió no recibir más mensajes (${m.id})` });
  if (o.etapa === 'ganado' && contacto.etapa !== 'ganado') await registrarVenta(sb, negocio.id, contacto.id, o.valor_venta || 0, 'agente', contacto.sede_id);
  const quien = contacto.nombre ?? o.nombre_cliente ?? m.perfil ?? 'Un cliente';
  const donde = m.canal === 'whatsapp' ? `+${m.de}` : m.canal;
  if (modulos.has('alertas') && o.temperatura === 'caliente' && contacto.temperatura !== 'caliente') {
    await alertar(sb, negocio, 'cliente_caliente', `Cliente caliente: ${quien} (${donde}). ${o.temperatura_motivo || o.resumen}`);
  }
  if (o.falta_informacion) await sb.from('sin_respuesta').insert({ negocio_id: negocio.id, pregunta: o.falta_informacion, contacto_id: contacto.id });
  if (o.atender_persona) {
    await sb.from('contactos').update({ en_humano: true, motivo_humano: o.motivo || o.resumen, ia_pausada_at: new Date().toISOString() }).eq('id', contacto.id);
    await alertar(sb, negocio, 'humano', `${quien} (${donde}) necesita una persona: ${o.motivo || o.resumen}`);
  }

  // Enlace de pago dentro del chat (módulo Enlace de pago)
  if (ctx.pagos && o.cobrar_valor > 0 && negocio.pasarela && negocio.pasarela_llave) {
    try {
      const ref = referencia('PAG');
      const sitio = process.env.NEXT_PUBLIC_SITIO_URL ?? '';
      const url = await crearEnlace(negocio.pasarela, negocio.pasarela_llave, {
        referencia: ref, valor: o.cobrar_valor, descripcion: o.cobrar_descripcion || `Compra en ${negocio.nombre}`,
        notificacion: negocio.pasarela === 'mercadopago' ? `${sitio}/api/pagos/mercadopago?n=${negocio.id}` : undefined,
      });
      await sb.from('cobros_chat').insert({ negocio_id: negocio.id, contacto_id: contacto.id, pasarela: negocio.pasarela, referencia: ref, valor: o.cobrar_valor, descripcion: o.cobrar_descripcion || null, url });
      respuesta = `${respuesta}\n\nAquí puedes pagar de forma segura: ${url}`.trim();
    } catch (e) {
      console.error('[pago]', e);
      await alertar(sb, negocio, 'humano', `No se pudo crear el enlace de pago para ${quien}: ${(e as Error).message.slice(0, 150)}`);
    }
  }

  // Agenda: ofrece horarios libres en botones (módulo Agenda y citas)
  if (ctx.agenda && o.agendar) {
    const desde = o.agendar_desde && !isNaN(Date.parse(o.agendar_desde)) ? new Date(o.agendar_desde) : new Date();
    try { await ofrecerHorarios(sb, negocio, canal, contacto.id, m.de, respuesta || '¿Qué horario te queda mejor?', desde, o.servicio_cita); return; }
    catch (e) { console.error('[agenda]', e); }
  }

  if (!respuesta) return;
  // Si el cliente habló con nota de voz, respondemos con voz mientras queden minutos del plan
  if (m.tipo === 'audio' && canal.audio && hayRespuestaConVoz() && !respuesta.includes('http') && (await quedaVoz(sb, negocio.id, negocio.plan as Plan))) {
    try {
      const audio = await textoAVoz(respuesta);
      const id = await canal.audio(m.de, audio);
      await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'saliente', autor: 'agente', tipo: 'audio', texto: respuesta, wa_message_id: id ?? null });
      await sb.from('consumo').insert({ negocio_id: negocio.id, tipo: 'voz_tts_car', cantidad: respuesta.length });
      return;
    } catch (e) { console.error('[tts]', e); }
  }
  await decir(respuesta);
}

/** Pasa una nota de voz a texto y la guarda en su mensaje. Si falla, el chat sigue y el equipo recibe una alerta si hay algo que arreglar. */
async function pasarATexto(sb: SB, negocioId: string, mensajeId: string, bajar: () => Promise<{ datos: ArrayBuffer; mime: string }>) {
  let texto = VOZ_FALLIDA;
  try {
    const { datos, mime } = await bajar();
    const t = await vozATexto(datos, mime);
    texto = t.texto || VOZ_FALLIDA;
    await sb.from('consumo').insert({ negocio_id: negocioId, tipo: 'voz_stt_seg', cantidad: t.segundos });
  } catch (e) {
    console.error('[voz]', negocioId, (e as Error).message);
    const aviso = e instanceof ErrorVoz ? e.aviso : undefined;
    if (aviso) {
      const { count } = await sb.from('alertas').select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId).eq('tipo', 'notas_de_voz').eq('atendida', false);
      if (!count) await sb.from('alertas').insert({ negocio_id: negocioId, tipo: 'notas_de_voz', detalle: aviso });
    }
  }
  const { error } = await sb.from('mensajes').update({ texto }).eq('negocio_id', negocioId).eq('wa_message_id', mensajeId);
  if (error) console.error('[voz] no se guardó el texto', negocioId, error.message);
  return texto;
}

/** El cliente acaba de autorizar: se pasan a texto las notas de voz que mandó antes, para que el agente responda lo que preguntó. */
async function pasarPendientes(sb: SB, negocioId: string, contactoId: string, canal: Canal) {
  const { data } = await sb.from('mensajes').select('wa_message_id, media_id').eq('contacto_id', contactoId).eq('tipo', 'audio').eq('texto', VOZ_SIN_AUTORIZAR)
    .order('created_at', { ascending: false }).limit(5);
  await Promise.all((data ?? []).map((x) => pasarATexto(sb, negocioId, x.wa_message_id!, async () => {
    if (!x.media_id || !canal.descargar) throw new Error('El canal no guarda el audio');
    return canal.descargar(x.media_id);
  })));
}

async function ofrecerHorarios(sb: SB, negocio: Negocio, canal: Canal, contactoId: string, a: string, texto: string, desde: Date, servicio = '') {
  const lista = await libres(sb, negocio, desde, Math.min(5, (canal.maxBotones ?? 6) - 1)); // el último botón es "Más horarios"
  const s = (servicio || '').replace(/\|/g, ' ').slice(0, 40);
  if (!lista.length) {
    await enviar(sb, canal, negocio.id, contactoId, a, `${texto}\n\nPor ahora no veo espacios libres en los próximos 14 días. Ya le aviso a una persona para buscarte un horario.`, 'agente');
    await alertar(sb, negocio, 'humano', 'Un cliente quiere cita y no hay horarios libres en el calendario.');
    return;
  }
  const botones = lista.map((d) => ({ id: `cita|${d.toISOString()}|${s}`, titulo: textoCorto(d) }));
  botones.push({ id: `citamas|${lista[lista.length - 1].toISOString()}|${s}`, titulo: 'Más horarios' });
  const id = await canal.botones(a, texto, botones);
  await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contactoId, direccion: 'saliente', autor: 'agente', texto: `${texto}\n[Horarios: ${lista.map(textoHora).join(' · ')}]`, wa_message_id: id ?? null });
}

/** Registra una venta cerrada. Es "recuperada" si antes hubo seguimiento o remarketing. */
export async function registrarVenta(sb: SB, negocioId: string, contactoId: string, valor: number, por: 'agente' | 'humano', sedeId?: string | null) {
  const { count } = await sb.from('mensajes').select('id', { count: 'exact', head: true }).eq('contacto_id', contactoId).in('autor', ['seguimiento', 'campana']);
  await sb.from('ventas').insert({ negocio_id: negocioId, contacto_id: contactoId, valor, por, recuperada: (count ?? 0) > 0, sede_id: sedeId ?? null });
  await sb.from('contactos').update({ etapa: 'ganado', valor_venta: valor }).eq('id', contactoId);
  // Si lo trajo un aliado, queda su comisión
  await sb.from('referidos_aliado').update({ valor_venta: valor, estado: 'compro' }).eq('negocio_id', negocioId).eq('contacto_id', contactoId).eq('estado', 'referido');
  const { data: refs } = await sb.from('referidos_aliado').select('id, aliado_id, valor_venta').eq('negocio_id', negocioId).eq('contacto_id', contactoId).eq('estado', 'compro');
  // Con el módulo de Lotes las comisiones se liquidan allá, no en Aliados
  const { data: lotes } = refs?.length ? await sb.from('negocio_modulos').select('modulo').eq('negocio_id', negocioId).eq('modulo', 'lotes').eq('activo', true).maybeSingle() : { data: null };
  for (const r of lotes ? [] : refs ?? []) {
    const { data: a } = await sb.from('aliados').select('comision_pct').eq('id', r.aliado_id).maybeSingle();
    if (a) await sb.from('referidos_aliado').update({ comision: Math.round(Number(r.valor_venta) * Number(a.comision_pct) / 100) }).eq('id', r.id);
  }
}

async function enviar(sb: SB, canal: Canal, negocioId: string, contactoId: string, a: string, texto: string, autor: string) {
  const id = await canal.texto(a, texto);
  await sb.from('mensajes').insert({ negocio_id: negocioId, contacto_id: contactoId, direccion: 'saliente', autor, texto, wa_message_id: id ?? null });
}

/** Guarda en el CRM el mensaje privado que se le envió a quien comentó en Instagram. */
export async function guardarPrivado(sb: SB, negocioId: string, igsid: string, usuarioIg: string | undefined, texto: string, mensajeId?: string) {
  const buscar = () => sb.from('contactos').select('id').eq('negocio_id', negocioId).eq('canal', 'instagram').eq('wa_id', igsid).maybeSingle();
  let { data: c } = await buscar();
  if (!c) {
    const nuevo = await sb.from('contactos').insert({ negocio_id: negocioId, canal: 'instagram', wa_id: igsid, nombre: usuarioIg ? `@${usuarioIg}` : null, origen: 'organico', ultimo_mensaje_at: new Date().toISOString() }).select('id').single();
    c = nuevo.data ?? (await buscar()).data; // si contestó al mismo tiempo, el webhook ya lo creó
    if (nuevo.data) await sb.from('consumo').insert({ negocio_id: negocioId, tipo: 'conversacion', cantidad: 1 });
  }
  if (!c) throw new Error('No se pudo crear el contacto');
  const { error } = await sb.from('mensajes').insert({ negocio_id: negocioId, contacto_id: c.id, direccion: 'saliente', autor: 'humano', texto, wa_message_id: mensajeId ?? null });
  if (error) throw new Error(error.message);
}

/** Canal para escribirle a un contacto ya guardado (lo usan el panel, el seguimiento y las campañas). */
export async function canalDeContacto(sb: SB, negocioId: string, canal: TipoCanal): Promise<Canal | null> {
  const { data: n } = await sb.from('negocios').select('wa_token, phone_number_id, page_token').eq('id', negocioId).single();
  if (!n) return null;
  if (canal === 'whatsapp') return n.wa_token && n.phone_number_id ? canalWhatsapp(n.phone_number_id, n.wa_token) : null;
  if (canal === 'tiktok') { const c = await cuentaTiktok(sb, negocioId); return c && canalTiktok(c.businessId, c.acceso); }
  return n.page_token ? canalMeta(canal, n.page_token) : null;
}

async function yaPreguntoAviso(sb: SB, contactoId: string) {
  const { count } = await sb.from('mensajes').select('id', { count: 'exact', head: true }).eq('contacto_id', contactoId).like('texto', '[aviso_privacidad]%');
  return (count ?? 0) > 0;
}

async function quedaVoz(sb: SB, negocioId: string, plan: Plan) {
  const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
  const { data } = await sb.from('consumo').select('cantidad').eq('negocio_id', negocioId).eq('tipo', 'voz_tts_car').gte('created_at', inicio.toISOString());
  const caracteres = (data ?? []).reduce((s, x) => s + Number(x.cantidad), 0);
  return caracteres / 900 < (PLANES[plan]?.minutosVoz ?? 0); // ~900 caracteres por minuto de voz
}

/** Alerta en el panel y al WhatsApp de la persona encargada (usa el número del negocio). */
export async function alertar(sb: SB, negocio: { id: string; humano_whatsapp: string | null; wa_token?: string | null; phone_number_id?: string | null }, tipo: string, detalle: string) {
  await sb.from('alertas').insert({ negocio_id: negocio.id, tipo, detalle });
  if (!negocio.humano_whatsapp || !negocio.wa_token || !negocio.phone_number_id) return;
  const c = { phoneNumberId: negocio.phone_number_id, token: negocio.wa_token };
  // Fuera de la ventana de 24 h solo se puede escribir con plantilla aprobada.
  const plantilla = process.env.META_PLANTILLA_ALERTA;
  try {
    if (plantilla) await wa.enviarPlantilla(c, negocio.humano_whatsapp, plantilla, [detalle.slice(0, 900)]);
    else await wa.enviarTexto(c, negocio.humano_whatsapp, `🔔 ${detalle}`);
  } catch (e) { console.error('[alerta]', e); }
}

/** Sugerencia de respuesta para la persona que atiende (no se envía). Guarda el consumo. */
export async function sugerir(sb: SB, negocioId: string, contactoId: string) {
  const { data: hist } = await sb.from('mensajes').select('autor, texto, created_at').eq('contacto_id', contactoId)
    .neq('autor', 'sistema').order('created_at', { ascending: false }).limit(30);
  const historial: Turno[] = (hist ?? []).reverse().filter((h) => h.texto).map((h) => ({
    rol: h.autor === 'cliente' ? 'cliente' : 'agente', texto: h.texto!, hora: new Date(h.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
  }));
  if (!historial.length) return { texto: '' };
  const ctx = await contextoAgente(sb, negocioId);
  const r = await responder(ctx, historial);
  if (r.uso) await sb.from('consumo').insert({ negocio_id: negocioId, tipo: 'ia_usd', cantidad: costoUsd(r.modelo, r.uso) });
  const texto = r.salida?.respuesta.trim() ?? '';
  if (texto) await sb.from('contactos').update({ ia_sugerencia: texto, ia_sugerencia_at: new Date().toISOString() }).eq('id', contactoId);
  return { texto };
}
