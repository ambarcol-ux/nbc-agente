// Procesa cada mensaje que llega por WhatsApp: CRM, autorización de datos, voz, agente y alertas.
import { admin } from './supabase';
import * as wa from './whatsapp';
import { vozATexto, textoAVoz } from './voz';
import { contextoAgente, responder, type Turno } from './agente';
import { PLANES, type Plan } from './planes';
import { costoUsd, SIN_SALDO } from './consumo-ia';

export const AVISO_VERSION = '2027-01';

type MensajeWa = {
  id: string; from: string; timestamp: string; type: string;
  text?: { body: string };
  audio?: { id: string; mime_type?: string };
  image?: { id: string; caption?: string };
  document?: { id: string; caption?: string; filename?: string };
  interactive?: { button_reply?: { id: string; title: string } };
  button?: { payload: string; text: string };
  referral?: { source_id?: string; source_type?: string; headline?: string; ctwa_clid?: string };
};

export async function procesarCambio(valor: {
  metadata?: { phone_number_id: string };
  contacts?: { profile?: { name?: string }; wa_id: string }[];
  messages?: MensajeWa[];
  statuses?: unknown[];
}) {
  if (!valor.messages?.length || !valor.metadata) return;
  const sb = admin();
  const { data: negocio } = await sb.from('negocios')
    .select('id, nombre, plan, agente_activo, wa_token, phone_number_id, humano_whatsapp, humano_nombre, aviso_privacidad, razon_social, responsable_datos')
    .eq('phone_number_id', valor.metadata.phone_number_id).maybeSingle();
  if (!negocio?.wa_token) return;
  const canal: wa.Canal = { phoneNumberId: negocio.phone_number_id!, token: negocio.wa_token };
  await sb.from('negocios').update({ ultimo_mensaje_at: new Date().toISOString() }).eq('id', negocio.id);

  for (const m of valor.messages) {
    const perfil = valor.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
    await procesarMensaje(sb, negocio, canal, m, perfil).catch((e) => console.error('[mensaje]', negocio.id, e));
  }
}

type Negocio = { id: string; nombre: string; plan: string; agente_activo: boolean; humano_whatsapp: string | null; humano_nombre: string | null; aviso_privacidad: string | null; razon_social: string | null; responsable_datos: string | null };
type SB = ReturnType<typeof admin>;

async function procesarMensaje(sb: SB, negocio: Negocio, canal: wa.Canal, m: MensajeWa, perfil?: string) {
  // 1. Contacto en el CRM (con el anuncio que lo trajo, si viene de uno)
  let { data: contacto } = await sb.from('contactos').select('*').eq('negocio_id', negocio.id).eq('wa_id', m.from).maybeSingle();
  const nuevo = !contacto;
  if (!contacto) {
    const { data } = await sb.from('contactos').insert({
      negocio_id: negocio.id, wa_id: m.from, nombre: perfil ?? null,
      origen: m.referral ? 'anuncio' : 'organico', anuncio_id: m.referral?.source_id ?? null, anuncio_titulo: m.referral?.headline ?? null,
    }).select('*').single();
    contacto = data;
    await sb.from('consumo').insert({ negocio_id: negocio.id, tipo: 'conversacion', cantidad: 1 });
  }
  if (!contacto) return;

  // 2. Texto del mensaje (las notas de voz se transcriben)
  let texto = m.text?.body ?? m.interactive?.button_reply?.title ?? m.button?.text ?? m.image?.caption ?? m.document?.caption ?? '';
  const boton = m.interactive?.button_reply?.id ?? m.button?.payload;
  let tipo = 'texto';
  if (m.type === 'audio' && m.audio) {
    tipo = 'audio';
    try {
      const { datos, mime } = await wa.descargarMedia(canal.token, m.audio.id);
      const t = await vozATexto(datos, mime);
      texto = t.texto;
      await sb.from('consumo').insert({ negocio_id: negocio.id, tipo: 'voz_stt_seg', cantidad: t.segundos });
    } catch (e) { console.error('[voz]', e); texto = '(nota de voz que no se pudo escuchar)'; }
  } else if (m.type === 'image') { tipo = 'imagen'; texto = texto || '(envió una imagen)'; }
  else if (m.type === 'document') { tipo = 'documento'; texto = texto || `(envió un documento ${m.document?.filename ?? ''})`; }

  const { error: dup } = await sb.from('mensajes').insert({
    negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'entrante', autor: 'cliente', tipo, texto,
    media_id: m.audio?.id ?? m.image?.id ?? m.document?.id ?? null, wa_message_id: m.id,
  });
  if (dup) return; // Meta reintenta el webhook: ya lo procesamos
  await sb.from('contactos').update({ ultimo_mensaje_at: new Date().toISOString(), ...(contacto.etapa === 'nuevo' ? { etapa: 'conversando' } : {}) }).eq('id', contacto.id);
  await wa.marcarLeido(canal, m.id);

  // 3. Autorización de datos (Ley 1581) antes de tratar sus datos
  if (!contacto.consentimiento_at) {
    if (boton === 'ley1581_si' || boton === 'ley1581_no') {
      const acepta = boton === 'ley1581_si';
      await sb.from('consentimientos').insert({ negocio_id: negocio.id, contacto_id: contacto.id, aviso_version: AVISO_VERSION, aceptado: acepta, tipo: 'tratamiento', evidencia: `Botón: ${texto} (${m.id})` });
      if (!acepta) {
        await enviar(sb, canal, negocio.id, contacto.id, m.from, 'Entendido, no guardaremos tus datos. Si quieres que te atienda una persona, escribe "asesor".', 'sistema');
        await sb.from('contactos').update({ en_humano: true, motivo_humano: 'No autorizó el tratamiento de datos' }).eq('id', contacto.id);
        return;
      }
      await sb.from('contactos').update({ consentimiento_at: new Date().toISOString() }).eq('id', contacto.id);
      contacto.consentimiento_at = new Date().toISOString();
      // Autorización comercial aparte, opcional y sin preseleccionar (Ley 1581)
      const pregunta = '¿También quieres recibir promociones y novedades por este medio? Puedes cambiarlo cuando quieras.';
      const idc = await wa.enviarBotones(canal, m.from, pregunta, [{ id: 'comercial_si', titulo: 'Sí, quiero' }, { id: 'comercial_no', titulo: 'No, gracias' }]).catch(() => null);
      await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'saliente', autor: 'sistema', texto: '[aviso_comercial] ' + pregunta, wa_message_id: idc ?? null });
    } else {
      const aviso = negocio.aviso_privacidad || `¡Hola! Gracias por escribir a ${negocio.nombre}. Para atenderte, ${negocio.razon_social ?? negocio.nombre} tratará tus datos según su política de privacidad (Ley 1581 de 2012), solo para responderte y darte información de nuestros productos. Puedes conocerlos, actualizarlos o pedir que los borremos escribiendo a ${negocio.responsable_datos ?? 'nuestro responsable de datos'}. ¿Nos autorizas?`;
      if (nuevo || !(await yaPreguntoAviso(sb, contacto.id))) {
        const id = await wa.enviarBotones(canal, m.from, aviso, [{ id: 'ley1581_si', titulo: 'Sí, autorizo' }, { id: 'ley1581_no', titulo: 'No autorizo' }]);
        await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'saliente', autor: 'sistema', texto: '[aviso_privacidad] ' + aviso, wa_message_id: id ?? null });
      }
      return;
    }
  }

  if (boton === 'comercial_si' || boton === 'comercial_no' || boton === 'baja') {
    const si = boton === 'comercial_si';
    await sb.from('contactos').update({ comercial: si }).eq('id', contacto.id);
    await sb.from('consentimientos').insert({ negocio_id: negocio.id, contacto_id: contacto.id, aviso_version: AVISO_VERSION, aceptado: si, tipo: 'comercial', evidencia: `Botón: ${texto} (${m.id})` });
    if (boton === 'baja') { await enviar(sb, canal, negocio.id, contacto.id, m.from, 'Listo, no te enviaremos más promociones. Si necesitas algo, aquí estamos.', 'sistema'); return; }
    if (!si) return;
  }

  // 4. Si está con una persona o el agente no está activo, solo avisamos
  if (contacto.en_humano || !negocio.agente_activo) return;

  // 5. Respuesta del agente
  const { data: hist } = await sb.from('mensajes').select('autor, texto, created_at').eq('contacto_id', contacto.id)
    .neq('autor', 'sistema').order('created_at', { ascending: false }).limit(30);
  const historial: Turno[] = (hist ?? []).reverse().filter((h) => h.texto).map((h) => ({
    rol: h.autor === 'cliente' ? 'cliente' : 'agente', texto: h.texto!, hora: new Date(h.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
  }));
  const ctx = await contextoAgente(sb, negocio.id);
  let resultado: Awaited<ReturnType<typeof responder>>;
  try { resultado = await responder(ctx, historial); }
  catch (e) {
    const msg = (e as Error).message;
    // Sin crédito en la cuenta de Claude: alerta a NBC (del ERP: lib/ai-credit-alert.ts)
    await sb.from('alertas').insert({ negocio_id: negocio.id, tipo: 'agente_caido', detalle: SIN_SALDO.test(msg) ? 'La cuenta de Claude se quedó sin crédito: recargar ya.' : `El agente falló: ${msg.slice(0, 200)}` });
    return;
  }
  if (resultado.uso) {
    await sb.from('consumo').insert([
      { negocio_id: negocio.id, tipo: 'tokens_entrada', cantidad: (resultado.uso.input_tokens ?? 0) + (resultado.uso.cache_read_input_tokens ?? 0) + (resultado.uso.cache_creation_input_tokens ?? 0) },
      { negocio_id: negocio.id, tipo: 'tokens_salida', cantidad: resultado.uso.output_tokens ?? 0 },
      { negocio_id: negocio.id, tipo: 'ia_usd', cantidad: costoUsd(resultado.modelo, resultado.uso) },
    ]);
  }
  const o = resultado.salida;
  if (!o) return;
  const r = { texto: o.respuesta.trim() };

  const cambios: Record<string, unknown> = {};
  if (o.temperatura) cambios.temperatura = o.temperatura;
  if (o.etapa) cambios.etapa = o.etapa;
  if (o.nombre_cliente && !contacto.nombre) cambios.nombre = o.nombre_cliente;
  if (o.objecion) cambios.notas = [contacto.notas, `Objeción: ${o.objecion}`].filter(Boolean).join('\n');
  if (o.valor_venta > 0) cambios.valor_venta = o.valor_venta;
  if (o.no_contactar) cambios.comercial = false;
  if (Object.keys(cambios).length) await sb.from('contactos').update(cambios).eq('id', contacto.id);
  if (o.no_contactar) await sb.from('consentimientos').insert({ negocio_id: negocio.id, contacto_id: contacto.id, aviso_version: AVISO_VERSION, aceptado: false, tipo: 'comercial', evidencia: `Pidió no recibir más mensajes (${m.id})` });
  if (o.etapa === 'ganado' && contacto.etapa !== 'ganado') {
    const { count } = await sb.from('mensajes').select('id', { count: 'exact', head: true }).eq('contacto_id', contacto.id).eq('autor', 'seguimiento');
    await sb.from('ventas').insert({ negocio_id: negocio.id, contacto_id: contacto.id, valor: o.valor_venta || 0, por: 'agente', recuperada: (count ?? 0) > 0 });
  }
  const quien = contacto.nombre ?? o.nombre_cliente ?? perfil ?? 'Un cliente';
  if (o.temperatura === 'caliente' && contacto.temperatura !== 'caliente') {
    await alertar(sb, canal, negocio, 'cliente_caliente', `Cliente caliente: ${quien} (+${m.from}). ${o.temperatura_motivo || o.resumen}`);
  }
  if (o.falta_informacion) await sb.from('sin_respuesta').insert({ negocio_id: negocio.id, pregunta: o.falta_informacion, contacto_id: contacto.id });
  if (o.atender_persona) {
    await sb.from('contactos').update({ en_humano: true, motivo_humano: o.motivo || o.resumen }).eq('id', contacto.id);
    await alertar(sb, canal, negocio, 'humano', `${quien} (+${m.from}) necesita una persona: ${o.motivo || o.resumen}`);
  }

  if (!r.texto) return;
  // Si el cliente habló con nota de voz, respondemos con voz mientras queden minutos del plan
  if (tipo === 'audio' && (await quedaVoz(sb, negocio.id, negocio.plan as Plan))) {
    try {
      const audio = await textoAVoz(r.texto);
      const id = await wa.enviarAudio(canal, m.from, audio);
      await sb.from('mensajes').insert({ negocio_id: negocio.id, contacto_id: contacto.id, direccion: 'saliente', autor: 'agente', tipo: 'audio', texto: r.texto, wa_message_id: id ?? null });
      await sb.from('consumo').insert({ negocio_id: negocio.id, tipo: 'voz_tts_car', cantidad: r.texto.length });
      return;
    } catch (e) { console.error('[tts]', e); }
  }
  await enviar(sb, canal, negocio.id, contacto.id, m.from, r.texto, 'agente');
}

async function enviar(sb: SB, canal: wa.Canal, negocioId: string, contactoId: string, a: string, texto: string, autor: string) {
  const id = await wa.enviarTexto(canal, a, texto);
  await sb.from('mensajes').insert({ negocio_id: negocioId, contacto_id: contactoId, direccion: 'saliente', autor, texto, wa_message_id: id ?? null });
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

/** Alerta en el panel y al celular de la persona encargada. */
export async function alertar(sb: SB, canal: wa.Canal, negocio: Negocio, tipo: string, detalle: string) {
  await sb.from('alertas').insert({ negocio_id: negocio.id, tipo, detalle });
  if (!negocio.humano_whatsapp) return;
  // Fuera de la ventana de 24 h solo se puede escribir con plantilla aprobada.
  const plantilla = process.env.META_PLANTILLA_ALERTA;
  try {
    if (plantilla) await wa.enviarPlantilla(canal, negocio.humano_whatsapp, plantilla, [detalle.slice(0, 900)]);
    else await wa.enviarTexto(canal, negocio.humano_whatsapp, `🔔 ${detalle}`);
  } catch (e) { console.error('[alerta]', e); }
}
