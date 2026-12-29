// Planes comerciales. Precios en pesos colombianos antes de IVA.
// Hay dos planes con mensajes e IA. Todo lo demás se vende aparte como módulo (lib/modulos.ts).
// "Solo módulos" es la base sin costo para quien no quiere mensajes ni IA: paga únicamente sus módulos y no sale en la página pública.
import { MARCA } from './marca.ts';

export type Plan = 'responde' | 'crece' | 'modulos';
/** Los que se ofrecen en la página pública. */
export type PlanPublico = Exclude<Plan, 'modulos'>;
export const IVA = 0.19;

export type Indicador = { clave: string; nombre: string; detalle: string; desde: Plan; modulo?: 'pauta' };

export const PLANES: Record<Plan, {
  nombre: string; para: string; equipo: string;
  /** false = sin chats, sin IA y sin conexiones con WhatsApp, Instagram o Messenger */
  mensajes: boolean;
  mensualidad: number; implementacion: number; diasImplementacion: string;
  conversaciones: number; minutosVoz: number; usuarios: number; indicadores: number;
  respuestaSoporte: string; cambiosMes: number; extraConversacion: number;
  /** Módulos que ya vienen en el plan, sin costo adicional */
  modulos: string[];
  incluye: string[];
}> = {
  responde: {
    nombre: 'Responde', para: 'El CRM con IA para empezar', equipo: 'Para el emprendedor y su equipo pequeño', mensajes: true,
    mensualidad: 150000, implementacion: 490000, diasImplementacion: '3 días hábiles',
    conversaciones: 500, minutosVoz: 60, usuarios: 2, indicadores: 4,
    respuestaSoporte: '1 día hábil', cambiosMes: 1, extraConversacion: 250,
    modulos: [],
    incluye: [
      'Implementación hecha por nuestro equipo técnico en unos 3 días hábiles',
      `IA en tu WhatsApp oficial, Instagram y Messenger, ${MARCA.textos.entrenada}`,
      'Conoce tu negocio: datos, catálogo, precios y preguntas frecuentes',
      'Responde al instante, de día y de noche, y entiende notas de voz (60 min de voz al mes)',
      'CRM que clasifica a cada cliente por temperatura y te lo pasa cuando hace falta una persona',
      '500 conversaciones al mes y hasta 2 usuarios',
      'Reporte automático de resultados por WhatsApp cada 15 días',
      'Soporte técnico por WhatsApp (1 día hábil) y 1 cambio de información al mes',
      'Aviso de privacidad y autorización de datos (Ley 1581)',
    ],
  },
  crece: {
    nombre: 'Crece', para: 'Responde + inventario y agenda', equipo: 'Para el negocio que vende productos o citas', mensajes: true,
    mensualidad: 300000, implementacion: 1000000, diasImplementacion: '6 días hábiles',
    conversaciones: 1000, minutosVoz: 120, usuarios: 5, indicadores: 8,
    respuestaSoporte: '4 horas hábiles', cambiosMes: 4, extraConversacion: 200,
    modulos: ['inventario', 'agenda'],
    incluye: [
      'Todo lo de Responde',
      'Inventario y disponibilidad: por sede, agenda de cada artículo, traslados, mantenimiento y catálogo público',
      'Agenda y citas: agendamiento en línea conectado a la IA, primeras visitas, llegada con QR y recordatorios',
      'La IA consulta tu inventario y tus horarios libres antes de responder',
      '1.000 conversaciones al mes, 120 min de voz y hasta 5 usuarios',
      'Tablero con 8 indicadores, incluidas las objeciones de tus clientes',
      'Soporte técnico por WhatsApp (4 horas hábiles) y 4 cambios de información al mes',
    ],
  },
  modulos: {
    nombre: 'Solo módulos', para: 'Los módulos, sin mensajes ni IA', equipo: 'Para el negocio que solo quiere organizar su operación', mensajes: false,
    mensualidad: 0, implementacion: 0, diasImplementacion: 'según los módulos',
    conversaciones: 0, minutosVoz: 0, usuarios: 4, indicadores: 0,
    respuestaSoporte: '1 día hábil', cambiosMes: 1, extraConversacion: 0,
    modulos: [],
    incluye: [
      'Los módulos que tengas activos, cada uno con su mensualidad',
      'Hasta 4 usuarios y una sede',
      'Soporte técnico por WhatsApp (1 día hábil) y 1 cambio de información al mes',
    ],
  },
};

/** El negocio usa chats, IA y conexiones. Solo es falso en "Solo módulos". */
export const conMensajes = (plan: string) => PLANES[plan as Plan]?.mensajes ?? true;
export const PLANES_PUBLICOS = (Object.keys(PLANES) as Plan[]).filter((p): p is PlanPublico => PLANES[p].mensajes);

export const INDICADORES: Indicador[] = [
  { clave: 'primera_respuesta', nombre: 'Tiempo de primera respuesta', detalle: 'Cuántos segundos tarda tu negocio en contestar.', desde: 'responde' },
  { clave: 'conversaciones', nombre: 'Conversaciones atendidas', detalle: 'Por día y por horario, incluidas las de la noche.', desde: 'responde' },
  { clave: 'temperatura', nombre: 'Clientes por temperatura', detalle: 'Fríos, tibios y calientes, según lo que preguntan.', desde: 'responde' },
  { clave: 'ventas', nombre: 'Ventas cerradas', detalle: 'Por el agente y las que pasó a una persona.', desde: 'responde' },
  { clave: 'conversion', nombre: 'Tasa de conversión', detalle: 'De cada 100 personas que escriben, cuántas compran.', desde: 'crece' },
  { clave: 'objeciones', nombre: 'Motivos de no compra', detalle: 'Precio, tiempo, "lo voy a pensar": las objeciones reales.', desde: 'crece' },
  { clave: 'recuperados', nombre: 'Clientes recuperados', detalle: 'Ventas que llegaron gracias al seguimiento automático.', desde: 'crece' },
  { clave: 'recompra', nombre: 'Clientes que vuelven', detalle: 'Recompra y clientes frecuentes en el mes.', desde: 'crece' },
  { clave: 'costo_interesado', nombre: 'Costo por cliente interesado', detalle: 'Cuánto pagas en pauta por cada persona que escribe.', desde: 'responde', modulo: 'pauta' },
  { clave: 'costo_venta', nombre: 'Costo por venta', detalle: 'Cuánto pagas en pauta por cada venta cerrada.', desde: 'responde', modulo: 'pauta' },
  { clave: 'roas', nombre: 'Retorno de la pauta', detalle: 'Cuántos pesos vendes por cada peso invertido.', desde: 'responde', modulo: 'pauta' },
  { clave: 'mejor_anuncio', nombre: 'Mejor anuncio', detalle: 'El creativo que más ventas trae, para repetirlo.', desde: 'responde', modulo: 'pauta' },
];

const ORDEN: Plan[] = ['responde', 'crece']; // "modulos" queda por fuera: no tiene indicadores de chats
export const incluyePlan = (plan: Plan, desde: Plan) => ORDEN.indexOf(plan) >= ORDEN.indexOf(desde);
export const conIva = (v: number) => Math.round(v * (1 + IVA));
export const pesos = (v: number) => '$' + Math.round(v).toLocaleString('es-CO');
