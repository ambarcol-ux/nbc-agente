// Agente de ventas: instrucciones de neuroventas de NBC + guion del sector + datos del negocio.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { textoFormulario } from './formulario';
import { modulosDe, type Modulo } from './modulos';
import { textoInventario } from './inventario';
import { textoCatalogos } from './catalogos';
import { textoLotes } from './lotes-servidor';
import type { Plan } from './planes';
import { admin } from './supabase';
import { claudeDe, MODELOS } from './claude';

// La propuesta pide un modelo rápido para la mayoría de mensajes y uno más capaz para el trabajo pesado.
export const MODELO_CHAT = process.env.AGENTE_MODELO || 'claude-haiku-5-5';
export const MODELO_PESADO = process.env.AGENTE_MODELO_PESADO || 'claude-opus-5-5';

export type Contexto = { sistema: string; negocio: { id: string; nombre: string; agente_nombre: string; plan: string }; agenda: boolean; pagos: boolean;
  /** Cliente de Claude con la clave propia del negocio y el modelo elegido */
  cliente: Anthropic; modelo: string };

/** Arma el contexto fijo del agente. Va primero y en caché porque casi nunca cambia. */
export async function contextoAgente(sb: SupabaseClient, negocioId: string, modulos?: Set<Modulo>): Promise<Contexto> {
  const { data: n } = await sb.from('negocios').select('id, nombre, sector, plan, agente_nombre, agencia_id, humano_nombre, horario_humano, ia_modelo, ia_instrucciones').eq('id', negocioId).single();
  // Lo que el plan permite y el negocio conectó (columnas privadas: se leen con permisos de servidor)
  const { data: priv } = await admin().from('negocios').select('google_refresh_token, pasarela, pasarela_llave').eq('id', negocioId).maybeSingle();
  const cliente = await claudeDe(admin(), negocioId);
  if (!n) throw new Error('Negocio no encontrado');
  if (!modulos) { const { data: f } = await sb.from('negocio_modulos').select('modulo, activo').eq('negocio_id', negocioId); modulos = modulosDe(n.plan as Plan, f ?? []); }
  // La agenda funciona con la agenda interna o con Google Calendar; los pagos necesitan la pasarela conectada
  const agenda = modulos.has('agenda'), pagos = modulos.has('pagos') && !!priv?.pasarela && !!priv?.pasarela_llave;
  const [{ data: base }, { data: plantilla }, { data: form }, { data: kb }, { data: faq }, inventario, { data: servicios }, { data: aliados }, lotes, catalogos] = await Promise.all([
    sb.from('instrucciones_base').select('contenido').eq('agencia_id', n.agencia_id).eq('activa', true).maybeSingle(),
    sb.from('plantillas_sector').select('nombre, guion, objeciones').eq('agencia_id', n.agencia_id).eq('sector', n.sector).maybeSingle(),
    sb.from('formularios').select('datos').eq('negocio_id', negocioId).maybeSingle(),
    sb.from('conocimiento').select('titulo, contenido').eq('negocio_id', negocioId).not('contenido', 'is', null),
    sb.from('preguntas').select('pregunta, respuesta').eq('negocio_id', negocioId).eq('aprobada', true),
    modulos.has('inventario') ? textoInventario(sb, negocioId) : Promise.resolve(''),
    agenda ? sb.from('servicios').select('nombre, duracion_min, precio, primera_visita').eq('negocio_id', negocioId).eq('activo', true) : Promise.resolve({ data: null }),
    modulos.has('aliados') ? sb.from('aliados').select('codigo, descuento_pct').eq('negocio_id', negocioId).eq('activo', true) : Promise.resolve({ data: null }),
    modulos.has('lotes') ? textoLotes(sb, negocioId) : Promise.resolve(''),
    modulos.has('catalogos') ? textoCatalogos(sb, negocioId) : Promise.resolve(''),
  ]);

  const partes = [
    `Eres ${n.agente_nombre}, el asesor de ventas por WhatsApp de ${n.nombre}. Atiendes a clientes reales en Colombia, en español.`,
    '## Metodología de ventas',
    base?.contenido || 'Escucha primero, identifica la necesidad, conecta con la emoción, presenta el beneficio antes que el precio, maneja la objeción con empatía y cierra con una pregunta concreta.',
    plantilla ? `## Guion del sector: ${plantilla.nombre}\n${plantilla.guion}\nObjeciones típicas:\n${(plantilla.objeciones as { objecion: string; respuesta: string }[]).map((o) => `- "${o.objecion}": ${o.respuesta}`).join('\n')}` : '',
    '## Información del negocio (del formulario de implementación)',
    textoFormulario(form?.datos ?? {}),
    kb?.length ? '## Catálogo y documentos\n' + kb.map((k) => `### ${k.titulo}\n${k.contenido}`).join('\n\n') : '',
    inventario ? `## Inventario al día (úsalo para disponibilidad; no ofrezcas lo agotado)\n${inventario}` : '',
    modulos.has('alquiler') ? '## Alquiler\nAntes de decir que un artículo está disponible, pregunta la fecha del evento y compárala con los días ocupados. Si el cliente quiere apartar, marca atender_persona: el apartado lo hace una persona.' : '',
    catalogos ? `## Catálogos en línea\n${catalogos}\nComparte solo el enlace del catálogo que sirve para lo que busca el cliente.` : '',
    lotes ? `## Proyectos de lotes\n${lotes}\nComparte el enlace del plano cuando pregunte por ubicación, precios o cuotas. Si quiere separar o comprar un lote, marca atender_persona: la separación la hace una persona. No prometas valorización ni fechas de escritura.` : '',
    servicios?.length ? '## Servicios que se agendan\n' + servicios.map((x) => `- ${x.nombre}: ${x.duracion_min} min${x.precio ? `, $${Number(x.precio).toLocaleString('es-CO')}` : ''}${x.primera_visita ? ' (primera visita o valoración)' : ''}`).join('\n') : '',
    aliados?.length ? '## Códigos de aliados\nSi el cliente escribe uno de estos códigos, aplícale su descuento sobre los precios: ' + aliados.map((a) => `${a.codigo} (${a.descuento_pct} %)`).join(', ') + '. No digas los códigos si no los menciona.' : '',
    faq?.length ? '## Preguntas frecuentes aprobadas\n' + faq.map((f) => `P: ${f.pregunta}\nR: ${f.respuesta}`).join('\n\n') : '',
    n.ia_instrucciones ? `## Reglas propias del negocio (respétalas siempre)\n${n.ia_instrucciones}` : '',
    n.humano_nombre ? `Cuando haga falta una persona, es ${n.humano_nombre}${n.horario_humano ? ` (horario ${n.horario_humano})` : ''}: dile al cliente que le escribe enseguida.` : '',
  ];
  partes.push(`## Capacidades activas
- Agenda: ${agenda ? 'sí. Cuando el cliente quiera una cita, pon agendar=true y servicio_cita: le llegan los horarios libres como botones para tocar uno. En tu respuesta dile que le envías los horarios; no escribas horas tú.' : 'no. Si quiere cita, toma sus datos y marca atender_persona.'}
- Pagos: ${pagos ? 'sí. Cuando el cliente confirme qué compra y el valor total esté claro según los precios del negocio, pon cobrar_valor y cobrar_descripcion: el enlace de pago llega justo después de tu mensaje. No escribas tú el enlace.' : 'no. Da los medios de pago del formulario.'}`);
  return { sistema: partes.filter(Boolean).join('\n\n'), negocio: { id: n.id, nombre: n.nombre, agente_nombre: n.agente_nombre, plan: n.plan }, agenda, pagos,
    cliente, modelo: n.ia_modelo === 'avanzado' ? MODELOS.avanzado : MODELOS.rapido };
}

// Respuesta en una sola llamada con salida estructurada (mismo patrón que la IA de WhatsApp del ERP Ámbar).
const ESQUEMA = {
  type: 'object', additionalProperties: false,
  required: ['respuesta', 'temperatura', 'temperatura_motivo', 'etapa', 'objecion', 'valor_venta', 'nombre_cliente', 'atender_persona', 'motivo', 'falta_informacion', 'resumen', 'no_contactar', 'agendar', 'servicio_cita', 'agendar_desde', 'cobrar_valor', 'cobrar_descripcion'],
  properties: {
    respuesta: { type: 'string', description: 'Mensaje que se envía al cliente' },
    temperatura: { type: 'string', enum: ['', 'frio', 'tibio', 'caliente'] },
    temperatura_motivo: { type: 'string', description: 'Señales en pocas palabras' },
    etapa: { type: 'string', enum: ['', 'conversando', 'interesado', 'negociando', 'ganado', 'perdido'] },
    objecion: { type: 'string', description: 'Motivo de no compra que dio en este mensaje (precio, tiempo, lo voy a pensar, otro); vacío si no' },
    valor_venta: { type: 'number', description: 'Valor en pesos si la venta quedó cerrada en este mensaje; 0 si no' },
    nombre_cliente: { type: 'string', description: 'Nombre que el cliente escribió; vacío si no' },
    atender_persona: { type: 'boolean' },
    motivo: { type: 'string', description: 'Por qué debe atenderlo una persona; vacío si no' },
    falta_informacion: { type: 'string', description: 'Dato del negocio que no tienes y que el dueño debe darte, en una frase; vacío si no falta nada' },
    resumen: { type: 'string', description: 'Resumen de una frase para el negocio' },
    no_contactar: { type: 'boolean', description: 'true si pide que no le escriban más' },
    agendar: { type: 'boolean', description: 'true para enviarle ya los horarios libres como botones (solo si la agenda está activa)' },
    servicio_cita: { type: 'string', description: 'Servicio de la cita; vacío si no se agenda' },
    agendar_desde: { type: 'string', description: 'Día desde el que quiere la cita, AAAA-MM-DD; vacío si no dijo' },
    cobrar_valor: { type: 'number', description: 'Valor en pesos del enlace de pago a enviar ahora (solo si los pagos están activos y el cliente confirmó su pedido); 0 si no' },
    cobrar_descripcion: { type: 'string', description: 'Qué se cobra, en pocas palabras; vacío si no' },
  },
} as const;

const REGLAS_FIJAS = `## Reglas fijas (lecciones de conversaciones reales; siempre se cumplen)
- Escribe como una persona real del negocio por WhatsApp: natural, cálida, frases cortas, máximo 4 frases y como mucho un emoji. Nada de listas, viñetas ni negritas.
- Adapta tu tono al del cliente. Responde primero exactamente lo que preguntó y luego da un solo paso siguiente.
- Primera respuesta, si solo saluda o escribe el mensaje que trae un anuncio: máximo 2 líneas, sin enlaces ni catálogo, y una sola pregunta fácil sobre lo que necesita. Con respuestas cortas siguen conversando muchos más clientes. El catálogo, los enlaces y la oferta van en la segunda respuesta.
- No saludes de nuevo si ya hubo saludo reciente. No repitas información ni enlaces que ya enviaste. Varía tus frases.
- Si el último mensaje del cliente lleva varias horas sin respuesta, empieza con una disculpa breve por la demora.
- Nunca digas que eres una IA o un bot, salvo que te lo pregunten directamente.
- Nunca inventes precios, disponibilidad, descuentos, fechas ni políticas: usa solo la información de arriba. Si no está, di con naturalidad que lo confirmas, marca atender_persona y escribe en falta_informacion qué dato falta.
- Resuelve tú primero; pasar a una persona es el último recurso: cuando lo pida, haya una queja, un cobro en discusión, un pedido grande, un tema delicado o una excepción.
- Si el último mensaje es una nota de voz que no se pudo escuchar, dilo con naturalidad y pide que la repita o te lo escriba. No adivines qué decía.
- No pidas datos sensibles (contraseñas, tarjetas, cédula completa).
- Si pide que no le escriban más, despídete con respeto y marca no_contactar.

## Temperatura del cliente
- caliente: tiene una necesidad concreta y cercana y muestra intención: pregunta cómo pagar, pide domicilio o cita, elige producto o dice que compra.
- frio: solo pregunta precio y no responde lo demás, contesta con monosílabos, la necesidad es lejana o el presupuesto no le alcanza.
- tibio: todo lo demás.
Cómo tratarlo: caliente → cierra de una con lo concreto; tibio → conversa y ofrece cuando muestre interés; frío → no insistas, deja la puerta abierta con la promoción vigente.`;

export type Salida = {
  respuesta: string; temperatura: '' | 'frio' | 'tibio' | 'caliente'; temperatura_motivo: string; etapa: string; objecion: string;
  valor_venta: number; nombre_cliente: string; atender_persona: boolean; motivo: string; falta_informacion: string; resumen: string; no_contactar: boolean;
  agendar: boolean; servicio_cita: string; agendar_desde: string; cobrar_valor: number; cobrar_descripcion: string;
};

export type Turno = { rol: 'cliente' | 'agente'; texto: string; hora?: string };

/** Responde al cliente. Devuelve la salida estructurada y el uso de tokens. */
export async function responder(ctx: Contexto, historial: Turno[]) {
  const chat = historial.map((t) => `${t.hora ? `[${t.hora}] ` : ''}${t.rol === 'cliente' ? 'Cliente' : ctx.negocio.agente_nombre}: ${t.texto}`).join('\n');
  const ahora = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  let max = 2000;
  for (let intento = 0; intento < 2; intento++) {
    const r = await ctx.cliente.messages.create({
      model: ctx.modelo, max_tokens: max,
      system: [{ type: 'text', text: `${ctx.sistema}\n\n${REGLAS_FIJAS}`, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA as unknown as Record<string, unknown> } },
      messages: [{ role: 'user', content: `Hora actual: ${ahora}\n<conversacion>\n${chat}\n</conversacion>\nResponde el último mensaje del cliente.` }],
    });
    if (r.stop_reason === 'max_tokens' && intento === 0) { max = 6000; continue; }
    if (r.stop_reason === 'refusal') return { salida: null, uso: r.usage, modelo: ctx.modelo };
    const t = r.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
    try { return { salida: JSON.parse(t?.text ?? '') as Salida, uso: r.usage, modelo: ctx.modelo }; }
    catch { return { salida: null, uso: r.usage, modelo: ctx.modelo }; }
  }
  return { salida: null, uso: null, modelo: ctx.modelo };
}

/** Cuando el dueño contesta una pregunta, encuentra las pendientes que piden lo mismo (del ERP: lib/ia-faltantes.ts). */
export async function pendientesIguales(claude: Anthropic, pregunta: string, respuesta: string, pendientes: { id: string; pregunta: string }[]) {
  if (!pendientes.length) return [] as string[];
  const lista = pendientes.map((p, i) => `[${i}] ${p.pregunta}`).join('\n');
  const r = await claude.messages.create({
    model: MODELO_CHAT, max_tokens: 1000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['ids'], properties: { ids: { type: 'array', items: { type: 'integer' } } } } } },
    system: 'Te doy una pregunta que el negocio ya respondió y una lista de preguntas pendientes. Devuelve en "ids" solo las pendientes que piden ESENCIALMENTE LO MISMO, de modo que la misma respuesta las conteste por completo. Ante la duda, no la incluyas.',
    messages: [{ role: 'user', content: `Pregunta: ${pregunta}\nRespuesta: ${respuesta}\n\nPendientes:\n${lista}` }],
  });
  const t = r.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
  try { return ((JSON.parse(t?.text ?? '{}').ids ?? []) as number[]).map((i) => pendientes[i]?.id).filter(Boolean) as string[]; } catch { return []; }
}

// ===== Trabajo pesado: catálogo → preguntas, preguntas de prueba, resumen del reporte =====

const ListaFaq = z.object({ preguntas: z.array(z.object({ pregunta: z.string(), respuesta: z.string() })) });

/** Lee un catálogo (texto, PDF o foto) y devuelve el texto útil y preguntas con respuesta para que el cliente las revise. */
export async function leerCatalogo(claude: Anthropic, entrada: { texto?: string; pdfBase64?: string; imagenBase64?: string; mime?: string }) {
  const contenido: Anthropic.ContentBlockParam[] = [];
  if (entrada.pdfBase64) contenido.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: entrada.pdfBase64 } });
  if (entrada.imagenBase64) contenido.push({ type: 'image', source: { type: 'base64', media_type: (entrada.mime || 'image/jpeg') as 'image/jpeg', data: entrada.imagenBase64 } });
  contenido.push({ type: 'text', text: `${entrada.texto ? `Contenido:\n${entrada.texto}\n\n` : ''}Este es material de un negocio (catálogo, lista de precios, menú o página web). Devuelve las preguntas que un cliente haría por WhatsApp con la respuesta exacta según el material: productos, precios, variantes, disponibilidad, horarios, domicilios. Solo datos que estén en el material; no inventes. En español de Colombia.` });
  const r = await claude.messages.parse({
    model: MODELO_PESADO, max_tokens: 16000, output_config: { effort: 'medium', format: zodOutputFormat(ListaFaq) },
    messages: [{ role: 'user', content: contenido }],
  });
  const extraido = await claude.messages.create({
    model: MODELO_PESADO, max_tokens: 16000, output_config: { effort: 'low' },
    messages: [{ role: 'user', content: [...contenido.slice(0, -1), { type: 'text', text: `${entrada.texto ? `Contenido:\n${entrada.texto}\n\n` : ''}Transcribe en texto plano y ordenado todo lo útil para vender: productos o servicios, precios, variantes, condiciones. Sin comentarios.` }] }],
  });
  const texto = extraido.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n');
  return { texto, preguntas: r.parsed_output?.preguntas ?? [] };
}

const ListaPruebas = z.object({ preguntas: z.array(z.string()) });

/** Genera 20 preguntas reales de clientes para probar el agente antes de activarlo. */
export async function preguntasDePrueba(ctx: Contexto) {
  const r = await ctx.cliente.messages.parse({
    model: MODELO_PESADO, max_tokens: 8000, output_config: { effort: 'medium', format: zodOutputFormat(ListaPruebas) },
    messages: [{ role: 'user', content: `Con esta información de un negocio, escribe 20 mensajes de WhatsApp como los escribiría un cliente real colombiano: precios, disponibilidad, domicilios, objeciones ("está caro", "lo voy a pensar"), una queja, uno que pida hablar con una persona y dos preguntas cuya respuesta no esté en la información.\n\n${ctx.sistema}` }],
  });
  return (r.parsed_output?.preguntas ?? []).slice(0, 20);
}

/** Lectura sencilla de los indicadores para el reporte de cada 15 días. */
export async function resumenReporte(claude: Anthropic, negocio: string, indicadores: Record<string, unknown>) {
  const r = await claude.messages.create({
    model: MODELO_PESADO, max_tokens: 2000, output_config: { effort: 'low' },
    messages: [{ role: 'user', content: `Escribe para el dueño de ${negocio} un resumen de 3 frases, cálido y concreto, de sus resultados de los últimos 15 días, con una recomendación práctica. Sin emojis de más ni tecnicismos. Indicadores: ${JSON.stringify(indicadores)}` }],
  });
  return r.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
}

/** Chat para enseñarle a la IA: responde al dueño y, si le contó algo nuevo del negocio, lo deja listo para guardar. */
export async function ensenar(ctx: Contexto, chat: { rol: 'dueno' | 'ia'; texto: string }[]) {
  const historial = chat.map((t) => `${t.rol === 'dueno' ? 'Dueño' : 'IA'}: ${t.texto}`).join('\n');
  const r = await ctx.cliente.messages.create({
    model: ctx.modelo, max_tokens: 1500,
    system: [{ type: 'text', text: `${ctx.sistema}\n\n## Ahora hablas con el dueño del negocio, no con un cliente
Te está enseñando o revisando lo que sabes. Responde corto y claro. Si te pregunta algo, contesta con lo que sabes y di si no lo sabes.
Si te cuenta un dato nuevo o corrige uno (precio, horario, política, producto, cómo vender), pon guardar=true con un título corto y el contenido redactado como lo usarías con un cliente. Si solo conversa, guardar=false.`, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['respuesta', 'guardar', 'titulo', 'contenido'],
      properties: { respuesta: { type: 'string' }, guardar: { type: 'boolean' }, titulo: { type: 'string' }, contenido: { type: 'string' } } } } },
    messages: [{ role: 'user', content: `<chat>\n${historial}\n</chat>\nResponde el último mensaje del dueño.` }],
  });
  const t = r.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
  const salida = r.stop_reason === 'refusal' ? null : (JSON.parse(t?.text ?? 'null') as { respuesta: string; guardar: boolean; titulo: string; contenido: string } | null);
  return { salida, uso: r.usage, modelo: ctx.modelo };
}

/** Aprende de las respuestas que dio una persona del negocio: propone preguntas frecuentes nuevas (quedan para aprobar). */
export async function aprenderDeChats(ctx: Contexto, conversaciones: string) {
  const r = await ctx.cliente.messages.create({
    model: ctx.modelo, max_tokens: 3000,
    system: [{ type: 'text', text: `${ctx.sistema}\n\n## Tarea
Lee conversaciones donde una persona del negocio respondió a clientes. Saca solo los datos del negocio que esa persona dio y que tú NO tienes en tu información (precios, horarios, políticas, disponibilidad, respuestas a objeciones). Nada de datos personales de los clientes. Si no hay nada nuevo, devuelve la lista vacía.`, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['aprendido'],
      properties: { aprendido: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['pregunta', 'respuesta'], properties: { pregunta: { type: 'string' }, respuesta: { type: 'string' } } } } } } } },
    messages: [{ role: 'user', content: `<conversaciones>\n${conversaciones}\n</conversaciones>` }],
  });
  const t = r.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
  const lista = r.stop_reason === 'refusal' ? [] : ((JSON.parse(t?.text ?? '{"aprendido":[]}') as { aprendido: { pregunta: string; respuesta: string }[] }).aprendido ?? []);
  return { lista: lista.slice(0, 10), uso: r.usage, modelo: ctx.modelo };
}
