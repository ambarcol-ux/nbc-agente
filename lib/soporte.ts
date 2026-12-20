// Agente de soporte de primer nivel: resuelve dudas del panel y crea el ticket si hace falta una persona.
import Anthropic from '@anthropic-ai/sdk';
import { MODELO_CHAT } from './agente';
import { PLANES, type Plan } from './planes';

let _c: Anthropic | null = null;
const claude = () => (_c ??= new Anthropic());

export type Video = { titulo: string; url: string; tema?: string };

const GUIA = `Eres el soporte de primer nivel de la plataforma del agente de ventas por WhatsApp de Neuro Business Center. Hablas con el dueño de un negocio o su equipo. Responde en español de Colombia, corto (máximo 5 frases), amable y con pasos concretos del panel.

Cómo funciona el panel:
- Tablero: indicadores del plan y avance de la implementación.
- CRM y chats: ver conversaciones, "Tomar" para responder tú (el agente se calla) y "Devolver al agente". Marcar una venta cerrada.
- Lo que sabe el agente: subir catálogo (PDF, foto, Excel o enlace), revisar y aprobar preguntas frecuentes, y contestar "Lo que el agente no supo" con un toque; desde ahí lo aprende.
- Cambios rápidos (en Lo que sabe el agente): precios, horarios y promociones los cambia el dueño cuando quiera.
- Formulario: la información base del negocio (10 pasos).
- WhatsApp: conectar el número oficial con el botón de Meta (unos 5 minutos). Con coexistencia se sigue usando la app de WhatsApp Business en el celular.
- Integraciones: Instagram y Messenger (en todos los planes), Google Calendar (módulo de agenda, opcional) y pasarela de pago (módulo Enlace de pago: Wompi, Bold o Mercado Pago).
- Embudo: mover clientes por etapa. Remarketing (módulo): enviar plantillas aprobadas a quien autorizó mensajes comerciales y seguimiento a 24 h, 3 y 7 días.
- Módulos: el plan Crece trae Inventario y Agenda. Los demás se piden en "Módulos" y los activa NBC: Remarketing, Pauta, Enlace de pago, Alertas, Contratos y firma, Caja y finanzas, Facturación electrónica con Siigo, Personas (asistencia y nómina), Tablero gerencial, Marketing con IA, Proveedores y compras, Aliados y referidos, Producción a la medida. Cada uno aparece en el menú cuando está activo.
- Sedes: la primera viene con el plan; cada sede adicional se suma a la mensualidad. Inventario, caja, agenda, personas y el tablero gerencial se llevan por sede.
- Agenda: enlace para agendar en línea y código QR de llegada que se escanea en la recepción.
- Contratos: se envía el enlace para firmar con el dedo desde el celular; se descarga en PDF con el botón Descargar PDF.
- Facturación: se conecta la cuenta de Siigo del negocio (usuario y llave de API). Los errores de Siigo se ven en la lista de documentos.
- Equipo: invitar usuarios según el plan. Mi plan: consumo del mes y facturas con enlace de pago.
- Pruebas: 20 preguntas reales antes de activar el agente.
Problemas típicos:
- "El agente no responde": revisar en Mi plan si hay factura vencida (a los 15 días se pausa), si la conversación está tomada por una persona, o si WhatsApp se desconectó. Si nada de eso, es un ticket crítico (se atiende en máximo 2 horas hábiles).
- "Respondió algo mal": contestar la pregunta en "Lo que el agente no supo" o corregir la pregunta frecuente; si es grave, ticket.
- Plantillas: las aprueba Meta; tardan de minutos a 1 día.
Cuándo crear ticket: algo técnico que no se resuelve con los pasos, cambios que debe hacer el equipo técnico, cobros, o si la persona lo pide. Nunca prometas tiempos distintos a los del plan. No inventes funciones.`;

const ESQUEMA = {
  type: 'object', additionalProperties: false, required: ['respuesta', 'crear_ticket', 'asunto', 'critica'],
  properties: {
    respuesta: { type: 'string' },
    crear_ticket: { type: 'boolean', description: 'true si hace falta el equipo técnico' },
    asunto: { type: 'string', description: 'Asunto corto del ticket, si se crea' },
    critica: { type: 'boolean', description: 'true si el agente dejó de responder a los clientes' },
  },
} as const;

export type Turno = { rol: 'usuario' | 'soporte'; texto: string };

export async function asistenteSoporte(d: { plan: Plan; negocio: string; estado: string; pausado: boolean; videos: Video[]; historial: Turno[] }) {
  const p = PLANES[d.plan];
  const ctx = `Negocio: ${d.negocio}. Plan ${p.nombre}: soporte en ${p.respuestaSoporte}, ${p.cambiosMes} cambio(s) de información al mes, ${p.conversaciones} conversaciones y ${p.minutosVoz} min de voz.
Estado: ${d.estado}${d.pausado ? ' · PAUSADO POR CARTERA (factura vencida hace más de 15 días)' : ''}.
${d.videos.length ? `Videos de ayuda (recomiéndalos con su enlace cuando sirvan):\n${d.videos.map((v) => `- ${v.titulo}: ${v.url}`).join('\n')}` : ''}`;
  const chat = d.historial.slice(-12).map((t) => `${t.rol === 'usuario' ? 'Usuario' : 'Soporte'}: ${t.texto}`).join('\n');
  const r = await claude().messages.create({
    model: MODELO_CHAT, max_tokens: 2000,
    system: [{ type: 'text', text: GUIA, cache_control: { type: 'ephemeral', ttl: '1h' } }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA as unknown as Record<string, unknown> } },
    messages: [{ role: 'user', content: `${ctx}\n<conversacion>\n${chat}\n</conversacion>\nResponde el último mensaje del usuario.` }],
  });
  const t = r.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
  try { return { ...(JSON.parse(t?.text ?? '') as { respuesta: string; crear_ticket: boolean; asunto: string; critica: boolean }), uso: r.usage }; }
  catch { return { respuesta: 'No pude procesar tu mensaje. Ya dejé una solicitud para el equipo técnico.', crear_ticket: true, asunto: 'Consulta de soporte', critica: false, uso: r.usage }; }
}
