// Módulos que el negocio agrega encima de su plan. Precios en pesos antes de IVA.
// Cada módulo se activa por negocio (tabla negocio_modulos) y todos sus datos llevan negocio_id: es multiempresa.
import type { Plan } from './planes.ts';
import { PLANES, conMensajes } from './planes.ts';

export type Modulo =
  | 'pos' | 'asistencia' | 'lotes' | 'cobranza' | 'alquiler' | 'catalogos'
  | 'remarketing' | 'pauta' | 'pagos' | 'alertas'
  | 'inventario' | 'agenda' | 'contratos' | 'caja' | 'facturacion' | 'personas'
  | 'gerencial' | 'marketing' | 'proveedores' | 'aliados' | 'produccion';

export type InfoModulo = {
  nombre: string; incluye: string;
  /** null = se cotiza */
  mensual: number | null; implementacion: number | null;
  grupo: 'Ventas' | 'Operación' | 'Administración' | 'Crecimiento';
  ruta: string; icono: string;
  /** Hecho para un cliente, o todavía sin precio de catálogo: no sale en la página pública ni se ofrece a otros negocios. */
  aMedida?: boolean;
};

export const MODULOS: Record<Modulo, InfoModulo> = {
  pos: { nombre: 'Punto de venta', incluye: 'Caja táctil por sede con pagos mixtos y devuelta, recibo, turnos de caja con cuadre, anulaciones con motivo y descuento automático del inventario', mensual: 75000, implementacion: 190000, grupo: 'Ventas', ruta: 'pos', icono: 'pos' },
  asistencia: { nombre: 'Asistencia y horas extra', incluye: 'Marcación de entrada y salida con QR por sede y ubicación, horarios y turnos, llegadas tarde, horas extra con aprobación, recargos nocturnos y dominicales, y paso a la nómina', mensual: 50000, implementacion: 190000, grupo: 'Administración', ruta: 'asistencia', icono: 'reloj' },
  lotes: { nombre: 'Lotes y comisiones', incluye: 'Plano interactivo con lotes disponibles, separados y vendidos, plan de cuotas con avisos de pago por WhatsApp, promesa de compraventa automática, simulador público, portal de vendedores y liquidación de comisiones. Usa Inventario, Contratos y Aliados', mensual: null, implementacion: null, grupo: 'Ventas', ruta: 'lotes', icono: 'lotes', aMedida: true },
  cobranza: { nombre: 'Recordatorios de pago', incluye: 'Lista de pagos pendientes por cliente y avisos por WhatsApp antes de vencer y cuando se vencen, con enlace de pago si el negocio lo tiene', mensual: null, implementacion: null, grupo: 'Ventas', ruta: 'cobranza', icono: 'campana', aMedida: true },
  alquiler: { nombre: 'Alquiler', incluye: 'Alquiler de vestidos, trajes o equipos por fecha: calendario de cada artículo sin cruces, entregas y devoluciones con firma, retrasos, depósitos en garantía, lavandería, arreglos y contrato para firmar. Usa Inventario', mensual: null, implementacion: null, grupo: 'Operación', ruta: 'alquiler', icono: 'percha', aMedida: true },
  catalogos: { nombre: 'Catálogos', incluye: 'Varios catálogos con su propio enlace por colección, categoría o sede, con o sin precios, y consulta de disponibilidad por fecha. Usa Inventario', mensual: null, implementacion: null, grupo: 'Ventas', ruta: 'catalogos', icono: 'catalogo', aMedida: true },
  remarketing: { nombre: 'Remarketing', incluye: 'Mensajes de seguimiento a clientes que no compraron (24 horas, 3 días, 7 días) y campañas por etapa con plantillas aprobadas', mensual: 75000, implementacion: 190000, grupo: 'Ventas', ruta: 'campanas', icono: 'campanas' },
  pauta: { nombre: 'Origen por anuncio y pauta', incluye: 'Qué anuncio trajo cada chat y resultados de la pauta en Meta: costo por cliente, costo por venta y retorno', mensual: 75000, implementacion: 190000, grupo: 'Crecimiento', ruta: 'pauta', icono: 'grafica' },
  pagos: { nombre: 'Enlace de pago', incluye: 'Cobro por Wompi, Bold o Mercado Pago dentro del chat', mensual: 50000, implementacion: 190000, grupo: 'Ventas', ruta: 'integraciones', icono: 'dinero' },
  alertas: { nombre: 'Alertas de cliente caliente', incluye: 'Aviso inmediato al vendedor cuando un cliente está listo para comprar', mensual: 50000, implementacion: 0, grupo: 'Ventas', ruta: '', icono: 'fuego' },
  inventario: { nombre: 'Inventario y disponibilidad', incluye: 'Inventario por sede, agenda de cada artículo, traslados, mantenimiento y catálogo público', mensual: 75000, implementacion: 290000, grupo: 'Operación', ruta: 'inventario', icono: 'caja' },
  agenda: { nombre: 'Agenda y citas', incluye: 'Agendamiento en línea conectado a la IA, primeras visitas, llegada con QR y recordatorios', mensual: 50000, implementacion: 190000, grupo: 'Operación', ruta: 'agenda', icono: 'calendario' },
  contratos: { nombre: 'Contratos y firma', incluye: 'Contratos con firma digital y PDF, abonos, cláusulas editables e historial', mensual: 75000, implementacion: 290000, grupo: 'Operación', ruta: 'contratos', icono: 'contrato' },
  caja: { nombre: 'Caja y finanzas', incluye: 'Cierres de caja, bancos y conciliación, cuentas por cobrar, gastos, depósitos y estado de resultados', mensual: 75000, implementacion: 290000, grupo: 'Administración', ruta: 'caja', icono: 'finanzas' },
  facturacion: { nombre: 'Facturación electrónica (Siigo)', incluye: 'Factura, recibos, anticipos, nota crédito y documento soporte. El negocio paga su licencia de Siigo', mensual: 75000, implementacion: 290000, grupo: 'Administración', ruta: 'facturacion', icono: 'factura' },
  personas: { nombre: 'Personas', incluye: 'Nómina, contratos laborales, vacaciones, incapacidades y asistencia básica con PIN', mensual: 75000, implementacion: 290000, grupo: 'Administración', ruta: 'personas', icono: 'equipo' },
  gerencial: { nombre: 'Tablero gerencial', incluye: 'Tablero en tiempo real, embudo por sede, metas y semáforo por sede', mensual: 75000, implementacion: 190000, grupo: 'Crecimiento', ruta: 'gerencial', icono: 'tablero' },
  marketing: { nombre: 'Marketing con IA', incluye: 'Contenido para redes, correos y promociones, e informe de anuncios. El consumo de IA va a la cuenta de Anthropic de tu empresa', mensual: 75000, implementacion: 190000, grupo: 'Crecimiento', ruta: 'marketing', icono: 'neuro' },
  proveedores: { nombre: 'Proveedores y compras', incluye: 'Gestión de proveedores, portal del proveedor, pagos y compras de inventario', mensual: 50000, implementacion: 190000, grupo: 'Administración', ruta: 'proveedores', icono: 'camion' },
  aliados: { nombre: 'Aliados y referidos', incluye: 'Portal de aliados, códigos de descuento, clientes referidos y comisiones', mensual: 50000, implementacion: 190000, grupo: 'Crecimiento', ruta: 'aliados', icono: 'aliados' },
  produccion: { nombre: 'Producción a la medida', incluye: 'Órdenes de trabajo por etapas para arreglos, confección u otro proceso propio del negocio', mensual: null, implementacion: null, grupo: 'Operación', ruta: 'produccion', icono: 'produccion' },
};

export const LISTA_MODULOS = Object.keys(MODULOS) as Modulo[];
/** Los que se ofrecen a cualquier negocio (sin los hechos a la medida). */
export const MODULOS_CATALOGO = LISTA_MODULOS.filter((m) => !MODULOS[m].aMedida);
export const esModulo = (m: string): m is Modulo => m in MODULOS;

/** Sede adicional (la primera viene con el plan). */
export const SEDE_ADICIONAL = 50000;

/** Módulos que viven en los chats, la IA o la conexión de WhatsApp: no sirven en el plan "Solo módulos". */
const DE_MENSAJES: Modulo[] = ['remarketing', 'cobranza', 'pauta', 'pagos', 'alertas', 'marketing'];
export const sirveEnPlan = (plan: Plan, m: Modulo) => conMensajes(plan) || !DE_MENSAJES.includes(m);

export const incluidoEnPlan = (plan: Plan, m: Modulo) => (PLANES[plan]?.modulos ?? []).includes(m);

type Activo = { modulo: string; activo: boolean; precio_mensual?: number | null; precio_implementacion?: number | null };

/** Módulos que el negocio puede usar: los del plan más los activados. */
export function modulosDe(plan: Plan, filas: Activo[]): Set<Modulo> {
  const s = new Set<Modulo>((PLANES[plan]?.modulos ?? []) as Modulo[]);
  for (const f of filas) if (f.activo && esModulo(f.modulo) && sirveEnPlan(plan, f.modulo)) s.add(f.modulo);
  return s;
}

/** Mensualidad del mes: plan + módulos que no vienen en el plan + sedes adicionales. */
export function mensualidad(plan: Plan, filas: Activo[], sedes: number) {
  const lineas: { clave: string; concepto: string; valor: number }[] = [];
  if (PLANES[plan].mensualidad > 0) lineas.push({ clave: 'plan', concepto: `Plan ${PLANES[plan].nombre}`, valor: PLANES[plan].mensualidad });
  for (const f of filas) {
    if (!f.activo || !esModulo(f.modulo) || incluidoEnPlan(plan, f.modulo) || !sirveEnPlan(plan, f.modulo)) continue;
    const valor = f.precio_mensual ?? MODULOS[f.modulo].mensual ?? 0; // producción a la medida: precio cotizado
    if (valor > 0) lineas.push({ clave: f.modulo, concepto: `Módulo ${MODULOS[f.modulo].nombre}`, valor });
  }
  const extra = Math.max(0, sedes - 1);
  if (extra) lineas.push({ clave: 'sede', concepto: `${extra} sede${extra > 1 ? 's' : ''} adicional${extra > 1 ? 'es' : ''}`, valor: extra * SEDE_ADICIONAL });
  return { lineas, total: lineas.reduce((s, l) => s + l.valor, 0) };
}

/** Valor de implementación de un módulo (0 si viene en el plan). */
export function implementacionModulo(plan: Plan, f: Activo) {
  if (!esModulo(f.modulo) || incluidoEnPlan(plan, f.modulo) || !sirveEnPlan(plan, f.modulo)) return 0;
  return f.precio_implementacion ?? MODULOS[f.modulo].implementacion ?? 0;
}
