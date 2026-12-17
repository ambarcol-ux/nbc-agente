// Planes comerciales de NBC. Precios en pesos colombianos antes de IVA.
export type Plan = 'responde' | 'vende' | 'crece';
export const IVA = 0.19;

export type Indicador = { clave: string; nombre: string; detalle: string; desde: Plan };

export const PLANES: Record<Plan, {
  nombre: string; para: string; equipo: string;
  mensualidad: number; implementacion: number; diasImplementacion: string;
  conversaciones: number; minutosVoz: number; usuarios: number; indicadores: number;
  respuestaSoporte: string; cambiosMes: number; extraConversacion: number;
  incluye: string[];
}> = {
  responde: {
    nombre: 'Responde', para: 'Para el emprendedor que empieza', equipo: 'Trabajas solo tú',
    mensualidad: 149000, implementacion: 490000, diasImplementacion: '3 días hábiles',
    conversaciones: 500, minutosVoz: 60, usuarios: 1, indicadores: 4,
    respuestaSoporte: '1 día hábil', cambiosMes: 1, extraConversacion: 250,
    incluye: [
      'Implementación hecha por nuestro equipo técnico en unos 3 días hábiles',
      'Agente de IA en tu WhatsApp oficial, con tu mismo número',
      'Ya viene entrenado en neuroventas y persuasión',
      'Conoce tu negocio: datos, catálogo, precios y preguntas frecuentes',
      'Responde al instante, de día y de noche',
      'Entiende notas de voz y responde con voz natural (60 min al mes)',
      '500 conversaciones al mes',
      'CRM que guarda cada cliente, lo que preguntó y qué tan listo está para comprar',
      'Te pasa la conversación cuando el cliente pide hablar contigo',
      'Reporte automático de resultados por WhatsApp cada 15 días',
      'Soporte técnico por WhatsApp (respuesta en 1 día hábil) y 1 cambio de información al mes',
      'Aviso de privacidad y autorización de datos (Ley 1581)',
    ],
  },
  vende: {
    nombre: 'Vende', para: 'Para el negocio que ya vende y tiene equipo pequeño', equipo: 'De 2 a 5 personas',
    mensualidad: 299000, implementacion: 890000, diasImplementacion: '5 días hábiles',
    conversaciones: 1000, minutosVoz: 120, usuarios: 3, indicadores: 8,
    respuestaSoporte: '8 horas hábiles', cambiosMes: 2, extraConversacion: 250,
    incluye: [
      'Implementación hecha por nuestro equipo técnico en unos 5 días hábiles',
      'Agente de IA en tu WhatsApp oficial, entrenado en neuroventas y persuasión',
      'También atiende Instagram y Messenger',
      'Entiende notas de voz y responde con voz natural (120 min al mes)',
      '1.000 conversaciones al mes',
      'Agenda citas y envía el enlace de pago dentro del chat',
      'Seguimiento automático a quien no respondió (24 horas, 3 días, 7 días)',
      'Remarketing a tus clientes según su etapa',
      'CRM con embudo de ventas y hasta 3 usuarios',
      'Tablero con 8 indicadores, incluidas las objeciones de tus clientes',
      'Alertas al celular cuando llega un cliente caliente',
      'Soporte técnico por WhatsApp (8 horas hábiles) y 2 cambios de información al mes',
    ],
  },
  crece: {
    nombre: 'Crece', para: 'Para la empresa mediana con equipo de ventas', equipo: 'De 6 a 50 personas',
    mensualidad: 890000, implementacion: 1890000, diasImplementacion: '8 días hábiles',
    conversaciones: 2000, minutosVoz: 300, usuarios: 5, indicadores: 12,
    respuestaSoporte: '4 horas hábiles', cambiosMes: 4, extraConversacion: 200,
    incluye: [
      'Implementación hecha por nuestro equipo técnico en unos 8 días hábiles',
      'Reunión de arranque con Neuro Business Center (60 min): metas, tablero y plan de trabajo',
      'Agente de IA en WhatsApp, Instagram y Messenger, entrenado en neuroventas',
      'Responde al instante y con voz natural (300 min al mes)',
      '2.000 conversaciones al mes',
      'Agenda y enlace de pago dentro del chat',
      'Seguimiento y remarketing automáticos por etapa',
      'CRM con embudo de ventas y hasta 5 usuarios',
      'Cada cliente queda marcado con el anuncio que lo trajo',
      'Tablero con 12 indicadores, incluidos costo por venta y retorno de la pauta',
      'Incluye Canva Pro, Claude Pro y Higgsfield (1 usuario cada uno)',
      'Reunión mensual de resultados con Neuro Business Center (45 min)',
    ],
  },
};

export const INDICADORES: Indicador[] = [
  { clave: 'primera_respuesta', nombre: 'Tiempo de primera respuesta', detalle: 'Cuántos segundos tarda tu negocio en contestar.', desde: 'responde' },
  { clave: 'conversaciones', nombre: 'Conversaciones atendidas', detalle: 'Por día y por horario, incluidas las de la noche.', desde: 'responde' },
  { clave: 'temperatura', nombre: 'Clientes por temperatura', detalle: 'Fríos, tibios y calientes, según lo que preguntan.', desde: 'responde' },
  { clave: 'ventas', nombre: 'Ventas cerradas', detalle: 'Por el agente y las que pasó a una persona.', desde: 'responde' },
  { clave: 'conversion', nombre: 'Tasa de conversión', detalle: 'De cada 100 personas que escriben, cuántas compran.', desde: 'vende' },
  { clave: 'objeciones', nombre: 'Motivos de no compra', detalle: 'Precio, tiempo, "lo voy a pensar": las objeciones reales.', desde: 'vende' },
  { clave: 'recuperados', nombre: 'Clientes recuperados', detalle: 'Ventas que llegaron gracias al seguimiento automático.', desde: 'vende' },
  { clave: 'recompra', nombre: 'Clientes que vuelven', detalle: 'Recompra y clientes frecuentes en el mes.', desde: 'vende' },
  { clave: 'costo_interesado', nombre: 'Costo por cliente interesado', detalle: 'Cuánto pagas en pauta por cada persona que escribe.', desde: 'crece' },
  { clave: 'costo_venta', nombre: 'Costo por venta', detalle: 'Cuánto pagas en pauta por cada venta cerrada.', desde: 'crece' },
  { clave: 'roas', nombre: 'Retorno de la pauta', detalle: 'Cuántos pesos vendes por cada peso invertido.', desde: 'crece' },
  { clave: 'mejor_anuncio', nombre: 'Mejor anuncio', detalle: 'El creativo que más ventas trae, para repetirlo.', desde: 'crece' },
];

const ORDEN: Plan[] = ['responde', 'vende', 'crece'];
export const incluyePlan = (plan: Plan, desde: Plan) => ORDEN.indexOf(plan) >= ORDEN.indexOf(desde);
export const conIva = (v: number) => Math.round(v * (1 + IVA));
export const pesos = (v: number) => '$' + Math.round(v).toLocaleString('es-CO');
