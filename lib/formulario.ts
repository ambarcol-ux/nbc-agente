// Formulario de implementación guiado: 10 pasos, con ejemplos, guardado de avance y adaptado al sector.
export type Campo = {
  id: string; etiqueta: string; ejemplo: string;
  tipo?: 'texto' | 'largo' | 'lista' | 'opcion' | 'archivo';
  opciones?: string[]; clave?: boolean; // clave: debe estar antes de enviar
  soloPlanes?: ('vende' | 'crece')[]; sectores?: string[];
};
export type Paso = { n: number; titulo: string; ayuda: string; campos: Campo[]; soloPlanes?: ('vende' | 'crece')[] };

export const SECTORES = [
  { id: 'restaurante', nombre: 'Restaurante y comidas' },
  { id: 'salud_estetica', nombre: 'Salud y estética' },
  { id: 'servicios', nombre: 'Servicios profesionales' },
  { id: 'tienda', nombre: 'Tienda y productos' },
  { id: 'general', nombre: 'Otro' },
];

export const PASOS: Paso[] = [
  { n: 1, titulo: 'Tu negocio', ayuda: 'Lo básico para que el agente sepa quién es y dónde atiende.', campos: [
    { id: 'nombre', etiqueta: 'Nombre del negocio', ejemplo: 'Arepas La Llanera', clave: true },
    { id: 'que_vende', etiqueta: '¿Qué vendes?', ejemplo: 'Arepas rellenas, combos familiares y jugos naturales', tipo: 'largo', clave: true },
    { id: 'ciudad', etiqueta: 'Ciudad y zonas que atiendes', ejemplo: 'Villavicencio: La Esperanza, Barzal, Centro', clave: true },
    { id: 'direccion', etiqueta: 'Dirección', ejemplo: 'Cra 33 # 15-20, local 2' },
    { id: 'horarios', etiqueta: 'Horarios de atención', ejemplo: 'Lunes a sábado 7 a. m. a 9 p. m.; domingos 8 a. m. a 2 p. m.', clave: true },
    { id: 'redes', etiqueta: 'Redes y página web', ejemplo: '@arepasllanera · www.arepasllanera.com' },
  ] },
  { n: 2, titulo: 'Catálogo y precios', ayuda: 'Sube tu catálogo en PDF, Excel o foto: lo leemos y lo convertimos en preguntas y respuestas que solo revisas.', campos: [
    { id: 'catalogo', etiqueta: 'Productos o servicios con precio', ejemplo: 'Combo familiar: 6 arepas + 2 jugos, $48.000', tipo: 'largo', clave: true },
    { id: 'archivo_catalogo', etiqueta: 'Archivo del catálogo (PDF, Excel o foto)', ejemplo: 'menu-2027.pdf', tipo: 'archivo' },
    { id: 'mas_vendidos', etiqueta: 'Los 5 más vendidos', ejemplo: '1. Combo familiar 2. Arepa de pollo 3. ...', tipo: 'largo' },
    { id: 'si_no_hay', etiqueta: '¿Qué ofrecer si algo no hay?', ejemplo: 'Si no hay jugo de mora, ofrecer maracuyá' },
  ] },
  { n: 3, titulo: 'Cómo se compra', ayuda: 'Los pasos para comprar y hasta dónde puede negociar el agente.', campos: [
    { id: 'pasos_compra', etiqueta: 'Pasos de la compra', ejemplo: 'Elige el combo, confirma dirección, paga por Nequi y enviamos', tipo: 'largo', clave: true },
    { id: 'medios_pago', etiqueta: 'Medios de pago', ejemplo: 'Nequi, Daviplata, efectivo contra entrega', clave: true },
    { id: 'domicilios', etiqueta: 'Domicilios: zonas, costo y tiempo', ejemplo: 'Toda la ciudad, $5.000, 35 a 45 minutos', tipo: 'largo' },
    { id: 'garantias', etiqueta: 'Garantías, cambios y devoluciones', ejemplo: 'Si el pedido llega mal, lo reponemos', tipo: 'largo' },
    { id: 'promociones', etiqueta: 'Promociones vigentes', ejemplo: 'Martes 2x1 en arepas sencillas' },
    { id: 'descuento_max', etiqueta: '¿Hasta dónde puede dar descuento el agente?', ejemplo: 'Máximo 10 % en pedidos de más de $100.000. Nunca en promociones.', clave: true },
  ] },
  { n: 4, titulo: 'Preguntas frecuentes', ayuda: 'Las 10 que más te hacen, con la respuesta que das hoy.', campos: [
    { id: 'faq', etiqueta: 'Pregunta y respuesta (una por línea, separadas por "→")', ejemplo: '¿Tienen opción vegetariana? → Sí, la arepa de queso con maduro', tipo: 'lista' },
  ] },
  { n: 5, titulo: 'Cliente y objeciones', ayuda: 'Las combinamos con los guiones de neuroventas de NBC.', campos: [
    { id: 'quien_compra', etiqueta: '¿Quién te compra y por qué?', ejemplo: 'Familias del barrio que no quieren cocinar el fin de semana', tipo: 'largo' },
    { id: 'objeciones', etiqueta: 'Las 5 objeciones más comunes y cómo las respondes hoy (una por línea, "→")', ejemplo: 'Está caro → El combo alcanza para 4 y trae jugos', tipo: 'lista' },
  ] },
  { n: 6, titulo: 'Límites y paso a humano', ayuda: 'Lo que el agente nunca debe decir y cuándo debe pasar a una persona.', campos: [
    { id: 'nunca', etiqueta: 'Lo que el agente nunca debe decir ni prometer', ejemplo: 'No prometer entregas en menos de 30 minutos', tipo: 'largo', clave: true },
    { id: 'cuando_humano', etiqueta: '¿Cuándo pasar a una persona?', ejemplo: 'Quejas, pedidos de más de 20 combos, eventos', tipo: 'largo' },
    { id: 'humano_nombre', etiqueta: '¿A quién?', ejemplo: 'Laura (administradora)', clave: true },
    { id: 'humano_whatsapp', etiqueta: 'WhatsApp de esa persona para las alertas', ejemplo: '573001234567', clave: true },
    { id: 'horario_humano', etiqueta: '¿En qué horario?', ejemplo: 'Lunes a sábado 9 a. m. a 7 p. m.' },
  ] },
  { n: 7, titulo: 'Tono de la marca', ayuda: 'Para que el agente suene como tu negocio.', campos: [
    { id: 'trato', etiqueta: '¿Tú o usted?', ejemplo: 'Tú', tipo: 'opcion', opciones: ['Tú', 'Usted'] },
    { id: 'emojis', etiqueta: '¿Emojis?', ejemplo: 'Sí, pocos', tipo: 'opcion', opciones: ['Sí', 'Pocos', 'No'] },
    { id: 'agente_nombre', etiqueta: 'Nombre del agente', ejemplo: 'Valentina' },
    { id: 'tres_palabras', etiqueta: 'Tres palabras que describan la marca', ejemplo: 'Cercana, rápida, casera' },
    { id: 'ejemplo_respuesta', etiqueta: 'Un ejemplo de una respuesta real que te guste', ejemplo: '¡Hola! Claro que sí, te lo enviamos calientico 😊', tipo: 'largo' },
  ] },
  { n: 8, titulo: 'Conversaciones reales (opcional)', ayuda: 'Dos o tres chats exportados de WhatsApp que terminaron en venta, con autorización del cliente.', campos: [
    { id: 'chats', etiqueta: 'Pega aquí los chats exportados', ejemplo: '[9:47 p. m.] Cliente: Hola, ¿hacen domicilios...', tipo: 'largo' },
    { id: 'chats_autorizados', etiqueta: 'Tengo autorización de esos clientes', ejemplo: 'Sí', tipo: 'opcion', opciones: ['Sí', 'No'] },
  ] },
  { n: 9, titulo: 'Datos legales', ayuda: 'Para el aviso de privacidad y la autorización de datos (Ley 1581 de 2012).', campos: [
    { id: 'razon_social', etiqueta: 'Razón social', ejemplo: 'Arepas La Llanera S.A.S.', clave: true },
    { id: 'nit', etiqueta: 'NIT o cédula', ejemplo: '901.234.567-8', clave: true },
    { id: 'responsable_datos', etiqueta: 'Responsable del tratamiento de datos y correo', ejemplo: 'Laura Gómez · datos@arepasllanera.com', clave: true },
  ] },
  { n: 10, titulo: 'Solo Vende y Crece', ayuda: 'Agenda, pagos, seguimiento y equipo.', soloPlanes: ['vende', 'crece'], campos: [
    { id: 'servicios_agenda', etiqueta: 'Servicios que se agendan, duración y disponibilidad', ejemplo: 'Limpieza facial, 60 min, martes a sábado 9 a 5', tipo: 'largo' },
    { id: 'pasarela', etiqueta: 'Pasarela de pago', ejemplo: 'Wompi', tipo: 'opcion', opciones: ['Wompi', 'Bold', 'Mercado Pago', 'Ninguna'] },
    { id: 'seguimiento', etiqueta: 'Mensajes de seguimiento', ejemplo: '24 h: ¿Te quedó alguna duda? · 3 días: Tenemos cupo esta semana', tipo: 'largo' },
    { id: 'usuarios', etiqueta: 'Usuarios del equipo (nombre y correo)', ejemplo: 'Laura · laura@...', tipo: 'lista' },
    { id: 'cuenta_publicitaria', etiqueta: 'Cuenta publicitaria de Meta (solo Crece)', ejemplo: 'act_123456789', soloPlanes: ['crece'] },
    { id: 'metas_mes', etiqueta: 'Metas del mes (solo Crece)', ejemplo: '60 ventas, costo por venta menor a $15.000', soloPlanes: ['crece'] },
  ] },
];

export type Datos = Record<string, string>;

export function pasosDelPlan(plan: string) {
  return PASOS.filter((p) => !p.soloPlanes || p.soloPlanes.includes(plan as 'vende'));
}

/** Lo que falta y es clave antes de enviar (por ejemplo, precios u horarios). */
export function faltantes(datos: Datos, plan: string) {
  return pasosDelPlan(plan).flatMap((p) =>
    p.campos.filter((c) => c.clave && !(datos[c.id] ?? '').trim() && (!c.soloPlanes || c.soloPlanes.includes(plan as 'vende')))
      .map((c) => ({ paso: p.n, titulo: p.titulo, campo: c.etiqueta })));
}

export function avance(datos: Datos, plan: string) {
  const campos = pasosDelPlan(plan).flatMap((p) => p.campos);
  const llenos = campos.filter((c) => (datos[c.id] ?? '').trim()).length;
  return Math.round((llenos / campos.length) * 100);
}

/** Convierte "pregunta → respuesta" por línea en pares. */
export function pares(texto = '') {
  return texto.split('\n').map((l) => l.split(/→|->/)).filter((p) => p.length >= 2 && p[0].trim() && p[1].trim())
    .map(([p, ...r]) => ({ pregunta: p.trim(), respuesta: r.join('→').trim() }));
}

/** Texto del formulario para las instrucciones del agente. */
export function textoFormulario(datos: Datos) {
  return PASOS.flatMap((p) => p.campos)
    .filter((c) => c.tipo !== 'archivo' && c.id !== 'chats_autorizados' && (datos[c.id] ?? '').trim())
    .filter((c) => c.id !== 'chats' || datos.chats_autorizados === 'Sí')
    .map((c) => `${c.etiqueta}: ${datos[c.id].trim()}`)
    .join('\n') || '(El negocio aún no ha llenado el formulario.)';
}

/** Ejemplos adaptados al sector, para que el cliente entienda qué escribir. */
export const EJEMPLOS_SECTOR: Record<string, Partial<Record<string, string>>> = {
  salud_estetica: {
    que_vende: 'Limpieza facial, depilación láser y masajes relajantes',
    catalogo: 'Limpieza facial profunda: 60 min, $120.000 · Depilación láser axilas: sesión $90.000',
    pasos_compra: 'Elige el servicio, agenda la cita, abona el 30 % y paga el resto en la sede',
    objeciones: 'Está caro → Incluye valoración y productos dermatológicos; puedes pagar por sesiones',
    nunca: 'No dar diagnósticos médicos ni prometer resultados garantizados',
  },
  servicios: {
    que_vende: 'Asesoría contable y declaración de renta para personas y pymes',
    catalogo: 'Declaración de renta persona natural: desde $250.000 · Contabilidad mensual pyme: $600.000',
    pasos_compra: 'Diagnóstico gratis de 15 min, cotización, firma de propuesta y pago del anticipo',
    objeciones: 'Lo voy a pensar → Te dejo la fecha límite de la DIAN y agendamos el diagnóstico gratis',
    nunca: 'No dar asesoría legal o tributaria definitiva por chat',
  },
  tienda: {
    que_vende: 'Ropa deportiva para mujer: leggings, tops y chaquetas',
    catalogo: 'Legging control abdomen: tallas S a XL, $89.000 · Top deportivo: $55.000',
    pasos_compra: 'Elige talla y color, confirma dirección, paga por transferencia o contra entrega',
    objeciones: '¿Y si no me queda? → Cambio de talla gratis en los primeros 8 días',
    nunca: 'No confirmar existencias sin revisar el inventario',
  },
};

export function ejemplo(campo: Campo, sector: string) {
  return EJEMPLOS_SECTOR[sector]?.[campo.id] ?? campo.ejemplo;
}
