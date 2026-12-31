// Modo demo: si no hay Supabase configurado, la app funciona con datos de ejemplo en memoria
// para poder ver el panel, los chats, las conexiones y la administración. Nada sale a WhatsApp ni a Meta.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { MARCA } from './marca';
import { mensualidad } from './modulos.ts';
import { planCuotas, sumarMeses, textoLiberacion } from './lotes.ts';
import { analizarJornada, fechaLocal, sumarDias, turnosDe, type Horario } from './asistencia.ts';

export const DEMO = !process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.DEMO === '1';

type Fila = Record<string, any>;
const AG = '00000000-0000-0000-0000-0000000000a1';
const N1 = 'd1000000-0000-4000-8000-000000000001', N2 = 'd1000000-0000-4000-8000-000000000002', N3 = 'd1000000-0000-4000-8000-000000000003';
const YO = 'd9000000-0000-4000-8000-000000000001', DUENO = 'd9000000-0000-4000-8000-000000000002';
let sec = 0;
const uid = () => `d5${String(++sec).padStart(6, '0')}-0000-4000-8000-${String(Date.now() % 1e12).padStart(12, '0')}`;
const hace = (min: number) => new Date(Date.now() - min * 60e3).toISOString();

/** Dibujo de ejemplo de un vestido, para no depender de fotos reales. */
const vestido = (c: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="#f4eff7"/><path d="M118 70q8 26 32 26t32-26l14 8-10 72q-6 20 2 40 40 80 62 160-100 34-200 0 22-80 62-160 8-20 2-40l-10-72z" fill="${c}"/><path d="M114 178q36 12 72 0" stroke="#fff" stroke-width="5" fill="none" opacity=".7"/></svg>`)}`;

function datos(): Record<string, Fila[]> {
  const t: Record<string, Fila[]> = {};
  t.agencias = [{ id: AG, nombre: MARCA.nombre, logo_url: null, color_primario: MARCA.colores.primario, color_secundario: MARCA.colores.oscuro, whatsapp_soporte: '573000000000', fondo_pauta_pct: 10,
    videos: [
      { tema: 'Empezar', titulo: 'Cómo conectar tu WhatsApp en 5 minutos', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { tema: 'Empezar', titulo: 'Llenar el formulario guiado', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { tema: 'CRM', titulo: 'Tomar una conversación y devolverla al agente', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
    ], created_at: hace(90 * 1440) }];
  const base = { ia_modo: 'automatico', ia_reactivar_horas: 12, ia_modelo: 'rapido', ia_aprender_solo: true, ia_instrucciones: 'Tutea al cliente y usa máximo un emoji por mensaje.\nNunca ofrezcas descuentos de más del 10 %.', ia_sin_saldo_at: null, anthropic_clave: null, anthropic_clave_fin: null, ia_aprendio_at: null,
    agencia_id: AG, wa_token: 'demo', page_token: null, coexistencia: true, humano_nombre: 'Laura', humano_whatsapp: '573001112233', aviso_privacidad: null,
    pausado_por_cartera: false, agenda: { duracion_min: 60, dias: [1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '18:00' }, google_calendario: 'primary', ultimo_mensaje_at: hace(4), plantilla_recordatorio: null,
    etapas_produccion: ['Recibido', 'En proceso', 'Control de calidad', 'Listo', 'Entregado'] };
  t.negocios = [
    { ...base, id: N1, nombre: 'Restaurante La Fogata', sector: 'restaurante', plan: 'crece', estado: 'activo', agente_nombre: 'Sofía', agente_activo: true, wa_numero: '+57 310 555 0101', phone_number_id: 'demo1',
      fb_page_id: 'p1', ig_id: 'ig1', page_token: 'demo', google_refresh_token: 'demo', pasarela: 'wompi', pasarela_llave: 'demo', created_at: hace(60 * 1440) },
    { ...base, id: N2, nombre: 'Clínica Bella Piel', sector: 'salud', plan: 'crece', estado: 'activo', agente_nombre: 'Valentina', agente_activo: true, wa_numero: '+57 311 555 0202', phone_number_id: 'demo2',
      fb_page_id: 'p2', ig_id: 'ig2', page_token: 'demo', google_refresh_token: 'demo', pasarela: 'bold', pasarela_llave: 'demo', meta_ads_cuenta: 'act_1', created_at: hace(40 * 1440) },
    { ...base, id: N3, nombre: 'Tienda Aurora', sector: 'tienda', plan: 'responde', estado: 'formulario', agente_nombre: 'Asistente', agente_activo: false, wa_numero: null, phone_number_id: null, wa_token: null,
      google_refresh_token: null, pasarela: null, created_at: hace(2 * 1440) },
  ];
  t.miembros = [{ user_id: YO, agencia_id: AG, negocio_id: null, rol: 'admin_agencia' }, { user_id: 'd9000000-0000-4000-8000-000000000002', agencia_id: null, negocio_id: N1, rol: 'dueno' },
    { user_id: 'd9000000-0000-4000-8000-000000000003', agencia_id: null, negocio_id: N1, rol: 'equipo' }];
  t.instrucciones_base = [{ id: uid(), agencia_id: AG, version: 1, activa: true, contenido: 'Metodología de ventas (ejemplo).\n1. Conecta con la emoción antes del precio.\n2. Haz una pregunta a la vez.\n3. Ofrece dos opciones, nunca una sola.\n4. Cierra con un siguiente paso concreto.', created_at: hace(30 * 1440) }];
  t.plantillas_sector = ['restaurante', 'salud', 'servicios', 'tienda'].map((s) => ({ id: uid(), agencia_id: AG, sector: s, nombre: s[0].toUpperCase() + s.slice(1), guion: `Guion de ventas para ${s} (ejemplo).`, objeciones: ['Está caro', 'Lo voy a pensar'] }));
  t.formularios = [
    { negocio_id: N1, datos: { nombre: 'Restaurante La Fogata', sector: 'restaurante', ciudad: 'Villavicencio', horario: 'Lunes a domingo, 12 m a 10 p. m.', catalogo: 'Carne a la llanera $42.000\nMamona para 2 $78.000\nPicada familiar $95.000', domicilios: 'Sí, $5.000 en el casco urbano', chats_autorizados: 'Sí' }, paso_actual: 10, enviado_at: hace(55 * 1440), updated_at: hace(55 * 1440) },
    { negocio_id: N2, datos: { nombre: 'Clínica Bella Piel', sector: 'salud' }, paso_actual: 10, enviado_at: hace(35 * 1440), updated_at: hace(35 * 1440) },
    { negocio_id: N3, datos: { nombre: 'Tienda Aurora', sector: 'tienda', ciudad: 'Villavicencio', horario: 'Lunes a sábado 9 a. m. a 7 p. m.' }, paso_actual: 3, enviado_at: null, updated_at: hace(60) },
  ];
  t.conocimiento = [{ id: uid(), negocio_id: N1, tipo: 'pdf', titulo: 'Menú 2026.pdf', contenido: 'Menú completo con precios', procesado: true, created_at: hace(50 * 1440) },
    { id: uid(), negocio_id: N1, tipo: 'enlace', titulo: 'Instagram del restaurante', url: 'https://instagram.com', procesado: true, created_at: hace(50 * 1440) }];
  t.preguntas = [
    ['¿Tienen domicilio?', 'Sí, en el casco urbano de Villavicencio por $5.000. Llega en 40 minutos aprox.', true],
    ['¿Cuánto vale la mamona?', 'La mamona para 2 personas vale $78.000 e incluye yuca, papa y guacamole.', true],
    ['¿Aceptan pago con tarjeta?', 'Sí, tarjeta, Nequi y efectivo. También te puedo enviar un enlace de pago.', true],
    ['¿Hacen eventos privados?', 'Sí, para grupos de 15 personas o más con reserva de 3 días.', false],
  ].map(([p, r, a], i) => ({ id: uid(), negocio_id: N1, pregunta: p, respuesta: r, aprobada: a, origen: i === 3 ? 'catalogo' : 'formulario', created_at: hace(40 * 1440) }));
  t.sin_respuesta = [{ id: uid(), negocio_id: N1, pregunta: '¿Tienen opción vegetariana?', contacto_id: null, respuesta: null, resuelta_at: null, created_at: hace(300) },
    { id: uid(), negocio_id: N1, pregunta: '¿Se puede llevar mascota?', contacto_id: null, respuesta: null, resuelta_at: null, created_at: hace(900) }];
  t.pruebas = ['¿Cuánto vale la picada?', 'Está muy caro', 'Quiero hablar con alguien'].map((p, i) => ({ id: uid(), negocio_id: N3, pregunta: p, respuesta_agente: ['La picada familiar vale $95.000 y alcanza para 4 personas. ¿Te la envío a domicilio o vienes al restaurante?', 'Te entiendo. La mamona para 2 sale a $39.000 por persona e incluye acompañantes. ¿Quieres que te cuente las promociones de esta semana?', 'Claro, ya le aviso a Laura para que te escriba en unos minutos.'][i], aprobada: i === 0 ? true : null, comentario: null, created_at: hace(60) }));

  // Clientes y conversaciones
  t.contactos = []; t.mensajes = []; t.ventas = []; t.consentimientos = []; t.citas = []; t.cobros_chat = [];
  const chats: [string, string, string, string, string, number, [string, string][], Fila?][] = [
    ['Camila Rojas', 'whatsapp', 'caliente', 'negociando', '573105550001', 6, [['c', 'Hola, ¿tienen mesa para 6 este sábado?'], ['a', '¡Hola Camila! Sí tenemos. ¿A qué hora te gustaría?'], ['c', 'Como a las 8 pm'], ['a', 'Perfecto. Estos son los horarios libres del sábado, elige el que te sirva 👇'], ['c', 'sáb 20 dic 8:00pm'], ['a', '¡Listo! Te esperamos el sábado 20 de diciembre a las 8:00 p. m. para 6 personas.']], { fecha_cita: hace(-3 * 1440) }],
    ['Andrés Gómez', 'instagram', 'caliente', 'ganado', 'ig_88221', 25, [['c', 'Vi su anuncio de la mamona, ¿cuánto vale?'], ['a', 'La mamona para 2 vale $78.000 con yuca, papa y guacamole. ¿Te la llevo a domicilio?'], ['c', 'Sí, para hoy a las 7'], ['a', 'Listo. Aquí puedes pagar de forma segura: https://checkout.wompi.co/l/demo'], ['s', '¡Recibimos tu pago de $83.000! Gracias por tu compra 🙌']], { valor_venta: 83000, origen: 'anuncio', anuncio_titulo: 'Mamona diciembre' }],
    ['María Fernanda', 'whatsapp', 'tibio', 'interesado', '573125550003', 70, [['c', 'Buenas, ¿hacen domicilios a Barzal?'], ['a', '¡Hola María Fernanda! Sí, al Barzal el domicilio vale $5.000. ¿Qué te gustaría pedir?'], ['c', 'Estoy mirando, ¿qué me recomiendas para 4?'], ['a', 'Para 4 la picada familiar ($95.000) es la favorita. ¿Te la separo?']]],
    ['Jorge Pérez', 'whatsapp', 'frio', 'perdido', '573135550004', 1500, [['c', 'precio'], ['a', '¡Hola! La carne a la llanera vale $42.000. ¿Para cuántas personas sería?'], ['c', 'muy caro'], ['a', 'Te entiendo. Esta semana hay 2x1 en jugos naturales. Cuando quieras, aquí estoy.']], { notas: 'Objeción: precio' }],
    ['Lina Vargas', 'messenger', 'tibio', 'conversando', 'fb_5531', 180, [['c', '¿Abren el 24 de diciembre?'], ['a', '¡Hola Lina! El 24 abrimos de 12 m a 6 p. m. ¿Quieres reservar?']]],
    ['Carlos Mejía', 'whatsapp', 'caliente', 'negociando', '573145550006', 12, [['c', 'Necesito hablar con alguien para un evento de 30 personas'], ['a', 'Claro, Carlos. Ya le aviso a Laura para que te escriba en unos minutos.'], ['h', 'Hola Carlos, soy Laura. Con gusto te ayudo con el evento. ¿Qué fecha tienes en mente?']], { en_humano: true, motivo_humano: 'Evento de 30 personas', asignado_a: 'd9000000-0000-4000-8000-000000000003', ia_pausada_at: hace(11), ia_sugerencia: 'Perfecto, Carlos. Para 30 personas te recomiendo el menú de parrilla con carpa: $80.000 por persona con bebida. ¿Te sirve el sábado 27 o prefieres otra fecha?', ia_sugerencia_at: hace(2) }],
    ['Diana Ruiz', 'whatsapp', 'tibio', 'ganado', '573155550007', 3000, [['c', 'Quiero pedir una picada'], ['a', '¡Hola Diana! La picada familiar vale $95.000. ¿A qué dirección te la envío?'], ['c', 'Calle 35 #20-15'], ['a', 'Perfecto, llega en unos 40 minutos.']], { valor_venta: 100000 }],
    ['Sebastián Torres', 'whatsapp', 'frio', 'conversando', '573165550008', 4000, [['c', '🎤 (nota de voz) Hola, ¿tienen parqueadero?'], ['a', '🔊 Sí, tenemos parqueadero gratis para clientes.']]],
  ];
  chats.forEach(([nombre, canal, temp, etapa, wa, min, conv, extra], i) => {
    const id = `d2000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
    t.contactos.push({ id, negocio_id: N1, canal, wa_id: wa, nombre, temperatura: temp, etapa, en_humano: false, origen: 'organico', comercial: i % 2 === 0, consentimiento_at: hace(min + 10), ultimo_mensaje_at: hace(min), created_at: hace(min + 20), notas: null, ...extra });
    conv.forEach(([q, texto], j) => t.mensajes.push({ id: uid(), negocio_id: N1, contacto_id: id, direccion: q === 'c' ? 'entrante' : 'saliente', autor: { c: 'cliente', a: 'agente', h: 'humano', s: 'sistema' }[q], tipo: texto.startsWith('🎤') || texto.startsWith('🔊') ? 'audio' : 'texto', texto, created_at: hace(min + (conv.length - j) * 2 - (q === 'c' ? 0 : 1.9)) }));
    if (etapa === 'ganado') t.ventas.push({ id: uid(), negocio_id: N1, contacto_id: id, valor: extra?.valor_venta ?? 0, por: 'agente', recuperada: i === 6, created_at: hace(min) });
  });
  t.publicaciones_demo = [['pub1', 'Mamona para compartir este fin de semana 🔥 Comenta INFO y te contamos.', 90, 3], ['pub2', 'Menú de Navidad: reserva tu mesa con tiempo.', 4000, 0]]
    .map(([id, caption, min, n]) => ({ id, negocio_id: N1, caption, media_type: 'IMAGE', timestamp: hace(min as number), comments_count: n }));
  t.comentarios_demo = [
    { id: 'com1', media_id: 'pub1', username: 'natalia.reyes', text: 'INFO por favor, ¿para cuántas personas alcanza?', timestamp: hace(12) },
    { id: 'com2', media_id: 'pub1', username: 'juancho_llanero', text: '¿Hacen domicilio a La Esperanza?', timestamp: hace(35), replies: { data: [{ id: 'com2r', username: 'lafogata.villavo', text: '¡Hola! Sí, el domicilio vale $5.000.', timestamp: hace(30) }] } },
    { id: 'com3', media_id: 'pub1', username: 'gana.dinero.ya', text: 'Gana dinero desde tu casa, entra a mi perfil', timestamp: hace(50), hidden: true },
  ];
  // Más actividad para el tablero (30 días)
  for (let k = 0; k < 60; k++) {
    const id = `d3000000-0000-4000-8000-${String(k + 1).padStart(12, '0')}`, min = (k * 677) % (29 * 1440) + 200;
    const temp = ['frio', 'tibio', 'caliente'][k % 3], etapa = ['conversando', 'interesado', 'ganado', 'perdido', 'negociando'][k % 5];
    t.contactos.push({ id, negocio_id: N1, canal: k % 4 === 0 ? 'instagram' : 'whatsapp', wa_id: `57300${k}`, nombre: null, temperatura: temp, etapa, en_humano: false, origen: k % 3 === 0 ? 'anuncio' : 'organico', anuncio_titulo: k % 3 === 0 ? 'Mamona diciembre' : null, comercial: k % 2 === 0, consentimiento_at: hace(min), ultimo_mensaje_at: hace(min), created_at: hace(min), notas: k % 5 === 3 ? ['Objeción: precio', 'Objeción: lo voy a pensar', 'Objeción: tiempo de entrega'][k % 3] : null });
    t.mensajes.push({ id: uid(), negocio_id: N1, contacto_id: id, direccion: 'entrante', autor: 'cliente', tipo: 'texto', texto: 'Hola', created_at: hace(min) },
      { id: uid(), negocio_id: N1, contacto_id: id, direccion: 'saliente', autor: k % 7 === 0 ? 'seguimiento' : 'agente', tipo: 'texto', texto: '¡Hola! ¿En qué te ayudo?', created_at: hace(min - 0.1) });
    if (etapa === 'ganado') t.ventas.push({ id: uid(), negocio_id: N1, contacto_id: id, valor: 60000 + (k % 4) * 20000, por: k % 6 === 0 ? 'humano' : 'agente', recuperada: k % 7 === 0, created_at: hace(min) });
  }
  t.citas.push({ id: uid(), negocio_id: N1, contacto_id: 'd2000000-0000-4000-8000-000000000001', servicio: 'Mesa para 6', inicio: hace(-3 * 1440), fin: hace(-3 * 1440 - 60), estado: 'agendada', created_at: hace(6) });
  t.cobros_chat.push({ id: uid(), negocio_id: N1, contacto_id: 'd2000000-0000-4000-8000-000000000002', pasarela: 'wompi', referencia: 'PAG-DEMO', valor: 83000, descripcion: 'Mamona para 2 + domicilio', url: 'https://checkout.wompi.co/l/demo', estado: 'pagado', pagado_at: hace(25), created_at: hace(30) });
  t.consumo = t.contactos.filter((c) => c.negocio_id === N1).map((c) => ({ id: uid(), negocio_id: N1, tipo: 'conversacion', cantidad: 1, created_at: c.created_at }))
    .concat([{ id: uid(), negocio_id: N1, tipo: 'ia_usd', cantidad: 1.84, created_at: hace(100) }, { id: uid(), negocio_id: N1, tipo: 'voz_tts_car', cantidad: 21000, created_at: hace(100) },
      { id: uid(), negocio_id: N2, tipo: 'conversacion', cantidad: 1, created_at: hace(100) }, { id: uid(), negocio_id: N2, tipo: 'ia_usd', cantidad: 3.1, created_at: hace(100) }]);
  t.ia_chat = [
    { id: uid(), negocio_id: N1, rol: 'dueno', texto: 'Desde enero el domicilio vale $6.000 en toda la ciudad.', guardado: null, user_id: null, created_at: hace(300) },
    { id: uid(), negocio_id: N1, rol: 'ia', texto: 'Anotado: desde enero el domicilio cuesta $6.000 en toda la ciudad. Se lo diré así a los clientes.', guardado: 'Domicilio desde enero', user_id: null, created_at: hace(299) },
  ];
  t.alertas = [{ id: uid(), negocio_id: N1, tipo: 'cliente_caliente', detalle: 'Cliente caliente: Camila Rojas (+573105550001). Quiere mesa para 6 el sábado.', atendida: false, created_at: hace(6) },
    { id: uid(), negocio_id: N1, tipo: 'venta', detalle: 'Pago recibido: $83.000 de Andrés Gómez (Mamona para 2 + domicilio).', atendida: false, created_at: hace(25) },
    { id: uid(), negocio_id: N1, tipo: 'humano', detalle: 'Carlos Mejía (+573145550006) necesita una persona: evento de 30 personas.', atendida: false, created_at: hace(12) },
    { id: uid(), negocio_id: N3, tipo: 'cliente_nuevo', detalle: 'Cliente nuevo: Tienda Aurora (responde).', atendida: false, created_at: hace(2 * 1440) }];
  t.tickets = [{ id: uid(), negocio_id: N1, asunto: 'Cambiar precio de la mamona', detalle: 'Subió a $82.000', canal: 'asistente', prioridad: 'normal', estado: 'en_proceso', primera_respuesta_at: hace(100), resuelto_at: null, created_at: hace(200) },
    { id: uid(), negocio_id: N2, asunto: 'Conectar Instagram nuevo', detalle: null, canal: 'panel', prioridad: 'normal', estado: 'resuelto', primera_respuesta_at: hace(3000), resuelto_at: hace(2900), created_at: hace(3100) }];
  t.campanas = [{ id: uid(), negocio_id: N1, nombre: 'Recuperar interesados de noviembre', plantilla: 'promo_regreso', filtro: { etapas: ['interesado'], temperaturas: [] }, enviados: 18, respondieron: 0, enviada_at: hace(5 * 1440), created_at: hace(5 * 1440) },
    { id: uid(), negocio_id: N1, nombre: 'Navidad: menú especial', plantilla: 'menu_navidad', filtro: { etapas: ['ganado'], temperaturas: [] }, enviados: 0, respondieron: 0, enviada_at: null, created_at: hace(60) }];
  const mes = new Date(); const per = (m: number) => new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() - m, 1)).toISOString().slice(0, 10);
  // Módulos: La Fogata tiene casi todos para mostrar el sistema completo; Bella Piel, los de ventas.
  const desde = per(1);
  const S1 = 'd6000000-0000-4000-8000-000000000001', S2 = 'd6000000-0000-4000-8000-000000000002', S3 = 'd6000000-0000-4000-8000-000000000003', S4 = 'd6000000-0000-4000-8000-000000000004';
  t.negocio_modulos = ['remarketing', 'pagos', 'alertas', 'pauta', 'contratos', 'caja', 'facturacion', 'personas', 'gerencial', 'marketing', 'proveedores', 'aliados', 'produccion']
    .map((m) => ({ negocio_id: N1, modulo: m, activo: true, precio_mensual: m === 'produccion' ? 120000 : null, precio_implementacion: m === 'produccion' ? 400000 : null, desde, created_at: hace(30 * 1440) }))
    .concat(['remarketing', 'pagos', 'alertas', 'pauta'].map((m) => ({ negocio_id: N2, modulo: m, activo: true, precio_mensual: null, precio_implementacion: null, desde, created_at: hace(30 * 1440) })));
  t.solicitudes_modulo = [{ id: uid(), negocio_id: N2, modulo: 'contratos', estado: 'pendiente', created_at: hace(300) }];
  t.sedes = [
    { id: S1, negocio_id: N1, nombre: 'Sede Centro', direccion: 'Calle 38 #31-20, Villavicencio', telefono: '6086700101', principal: true, activa: true, created_at: hace(60 * 1440) },
    { id: S2, negocio_id: N1, nombre: 'Sede Barzal', direccion: 'Carrera 33 #15-40, Villavicencio', telefono: '6086700102', principal: false, activa: true, created_at: hace(20 * 1440) },
    { id: S3, negocio_id: N2, nombre: 'Principal', direccion: null, telefono: null, principal: true, activa: true, created_at: hace(40 * 1440) },
    { id: S4, negocio_id: N3, nombre: 'Principal', direccion: null, telefono: null, principal: true, activa: true, created_at: hace(2 * 1440) },
  ];
  const hoy = new Date().toISOString().slice(0, 10), dia = (d: number) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  const prod = (i: number) => `d7000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  t.productos = [
    ['Carne a la llanera', 'PL-01', 'Platos', 'venta', 42000, 18000, 0],
    ['Mamona para 2', 'PL-02', 'Platos', 'venta', 78000, 34000, 0],
    ['Picada familiar', 'PL-03', 'Platos', 'venta', 95000, 41000, 0],
    ['Carne de ternera (kg)', 'IN-01', 'Insumos', 'venta', 0, 38000, 20],
    ['Carpa para eventos 6x6', 'AL-01', 'Alquiler', 'alquiler', 350000, 0, 0],
    ['Juego de mesa y 8 sillas', 'AL-02', 'Alquiler', 'alquiler', 90000, 0, 0],
  ].map(([nombre, sku, categoria, modo, precio, costo, min], i) => ({ id: prod(i + 1), negocio_id: N1, nombre, sku, categoria, descripcion: null, modo, precio, costo, stock_minimo: min, foto_url: null, publico: categoria !== 'Insumos', activo: true, created_at: hace(50 * 1440) }));
  t.existencias = [[4, S1, 14, 0], [4, S2, 6, 0], [5, S1, 3, 1], [6, S1, 12, 0], [6, S2, 6, 0], [1, S1, 40, 0], [2, S1, 25, 0], [3, S1, 20, 0]]
    .map(([i, sede, cantidad, mant]) => ({ producto_id: prod(i as number), sede_id: sede, negocio_id: N1, cantidad, en_mantenimiento: mant }));
  t.movimientos_inventario = [{ id: uid(), negocio_id: N1, producto_id: prod(4), sede_id: S1, sede_destino_id: null, tipo: 'entrada', cantidad: 30, nota: 'Compra a Carnes del Llano', origen: 'compra', user_id: null, created_at: hace(3 * 1440) },
    { id: uid(), negocio_id: N1, producto_id: prod(4), sede_id: S1, sede_destino_id: S2, tipo: 'traslado', cantidad: 6, nota: null, origen: 'manual', user_id: null, created_at: hace(2 * 1440) }];
  t.reservas_articulo = [{ id: uid(), negocio_id: N1, producto_id: prod(5), sede_id: S1, contacto_id: 'd2000000-0000-4000-8000-000000000006', cliente: 'Carlos Mejía', desde: dia(5), hasta: dia(6), cantidad: 1, estado: 'reservado', contrato_id: null, created_at: hace(600) }];
  t.servicios = [{ id: uid(), negocio_id: N1, nombre: 'Reserva de mesa', duracion_min: 90, precio: null, primera_visita: false, activo: true, created_at: hace(50 * 1440) },
    { id: uid(), negocio_id: N1, nombre: 'Degustación para eventos', duracion_min: 60, precio: 0, primera_visita: true, activo: true, created_at: hace(50 * 1440) },
    { id: uid(), negocio_id: N2, nombre: 'Valoración', duracion_min: 30, precio: 0, primera_visita: true, activo: true, created_at: hace(40 * 1440) }];
  const C1 = 'd8000000-0000-4000-8000-000000000001';
  t.plantillas_contrato = [{ id: uid(), negocio_id: N1, nombre: 'Evento privado', cuerpo: 'CONTRATO N.º {{numero}}\n\n{{negocio}} y {{cliente}}, identificado con {{documento}}, acuerdan el servicio de {{detalle}} por {{valor}}, el {{fecha}}.', clausulas: [{ titulo: 'Abono', texto: 'El cliente paga el 50 % para separar la fecha.' }, { titulo: 'Cancelación', texto: 'Si cancela con menos de 3 días, el abono no se devuelve.' }], created_at: hace(30 * 1440) }];
  t.contratos = [{ id: C1, negocio_id: N1, numero: 1, sede_id: S1, contacto_id: 'd2000000-0000-4000-8000-000000000006', plantilla_id: t.plantillas_contrato[0].id, cliente_nombre: 'Carlos Mejía', cliente_documento: 'CC 86.055.123', cliente_telefono: '573145550006', cliente_correo: null,
    detalle: 'Evento privado para 30 personas con carpa', valor: 2400000, cuerpo: 'CONTRATO N.º 1\n\nRestaurante La Fogata y Carlos Mejía, identificado con CC 86.055.123, acuerdan el servicio de evento privado para 30 personas con carpa por $2.400.000.',
    clausulas: t.plantillas_contrato[0].clausulas, estado: 'enviado', token_firma: 'demofirma0001', firma_png: null, firmado_at: null, firmado_ip: null, firmado_agente: null, created_at: hace(500) }];
  t.abonos = [{ id: uid(), negocio_id: N1, contrato_id: C1, valor: 1200000, metodo: 'transferencia', fecha: hoy, nota: 'Abono 50 %', created_at: hace(400) }];
  t.historial_contrato = [{ id: uid(), negocio_id: N1, contrato_id: C1, evento: 'creado', detalle: null, created_at: hace(500) }, { id: uid(), negocio_id: N1, contrato_id: C1, evento: 'abono', detalle: '$1.200.000', created_at: hace(400) }];
  const CB = 'd8100000-0000-4000-8000-000000000001';
  t.cuentas_bancarias = [{ id: CB, negocio_id: N1, nombre: 'Bancolombia ahorros', banco: 'Bancolombia', numero: '***4521', saldo_inicial: 3500000, created_at: hace(60 * 1440) }];
  t.movimientos_caja = [
    ['ingreso', 'ventas', 640000, 'efectivo', null, hoy, S1, 'Ventas del día'], ['ingreso', 'ventas', 380000, 'tarjeta', CB, hoy, S1, 'Datáfono'],
    ['gasto', 'insumos', 120000, 'efectivo', null, hoy, S1, 'Verduras'], ['deposito', 'deposito', 300000, 'efectivo', CB, hoy, S1, 'Consignación'],
    ['ingreso', 'abonos', 1200000, 'transferencia', CB, hoy, S1, 'Abono contrato 1'], ['ingreso', 'ventas', 410000, 'efectivo', null, hoy, S2, 'Ventas del día'],
    ['gasto', 'arriendo', 2800000, 'transferencia', CB, dia(-10), S1, 'Arriendo diciembre'], ['gasto', 'nomina', 3900000, 'transferencia', CB, dia(-5), null, 'Nómina primera quincena'],
    ['ingreso', 'ventas', 9800000, 'efectivo', null, dia(-7), S1, 'Ventas de la semana'],
  ].map(([tipo, categoria, valor, metodo, cuenta, fecha, sede, descripcion], i) => ({ id: uid(), negocio_id: N1, sede_id: sede, tipo, categoria, valor, metodo, cuenta_id: cuenta, fecha, descripcion, origen: i === 4 ? 'abono' : 'manual', origen_id: null, conciliado: i === 6, cierre_id: null, created_at: hace(i * 60) }));
  t.cierres_caja = [{ id: uid(), negocio_id: N1, sede_id: S1, fecha: dia(-1), esperado: 520000, contado: 515000, diferencia: -5000, nota: 'Faltan $5.000 de devueltas', user_id: DUENO, created_at: hace(1440) }];
  t.siigo_config = []; t.documentos_electronicos = [{ id: uid(), negocio_id: N1, tipo: 'factura', contrato_id: null, referencia_id: null, tercero_nombre: 'Andrés Gómez', tercero_documento: '1121000000', tercero_correo: null,
    items: [{ codigo: 'PL-02', descripcion: 'Mamona para 2', cantidad: 1, precio: 78000, iva: false }], total: 78000, estado: 'borrador', siigo_id: null, numero: null, cufe: null, error: null, enviado_at: null, created_at: hace(25) }];
  const E1 = 'd8200000-0000-4000-8000-000000000001', E2 = 'd8200000-0000-4000-8000-000000000002';
  t.empleados = [{ id: E1, negocio_id: N1, sede_id: S1, nombre: 'Laura Martínez', documento: '1121876543', cargo: 'Administradora', telefono: '573001112233', correo: 'laura@lafogata.co', salario: 2600000, tipo_contrato: 'indefinido', inicio: '2025-03-01', fin: null, activo: true, pin: '1234', created_at: hace(60 * 1440) },
    { id: E2, negocio_id: N1, sede_id: S2, nombre: 'Julián Rey', documento: '1121334455', cargo: 'Mesero', telefono: '573004445566', correo: null, salario: 1927746, tipo_contrato: 'fijo', inicio: '2026-06-01', fin: '2027-05-31', activo: true, pin: '5678', created_at: hace(60 * 1440) }];
  t.asistencias = [{ id: uid(), negocio_id: N1, empleado_id: E1, entrada: hace(8 * 60), salida: null, created_at: hace(8 * 60) }, { id: uid(), negocio_id: N1, empleado_id: E2, entrada: hace(26 * 60), salida: hace(18 * 60), created_at: hace(26 * 60) }];
  t.novedades_nomina = [{ id: uid(), negocio_id: N1, empleado_id: E2, tipo: 'hora_extra', desde: dia(-3), hasta: dia(-3), dias: null, horas: 4, valor: null, nota: 'Evento del sábado', created_at: hace(3 * 1440) }];
  t.nominas = [];
  const primero = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth(), 1)).toISOString().slice(0, 10);
  t.metas = [{ id: uid(), negocio_id: N1, sede_id: S1, mes: primero, ventas: 1300000, clientes: 40 }, { id: uid(), negocio_id: N1, sede_id: S2, mes: primero, ventas: 500000, clientes: 15 }];
  t.piezas_marketing = [{ id: uid(), negocio_id: N1, tipo: 'post', tema: 'Menú de Navidad', contenido: 'Esta Navidad, la mesa la ponemos nosotros 🎄\nMamona para 2 + postre por $85.000. Reserva por WhatsApp.\n#Villavicencio #ComidaLlanera', costo_usd: 0.02, created_at: hace(2 * 1440) }];
  const PV = 'd8300000-0000-4000-8000-000000000001';
  t.proveedores = [{ id: PV, negocio_id: N1, nombre: 'Carnes del Llano SAS', nit: '900123456-7', contacto: 'Hernán', telefono: '573108889900', correo: null, token_portal: 'demoproveedor1', activo: true, created_at: hace(60 * 1440) }];
  t.compras = [{ id: uid(), negocio_id: N1, proveedor_id: PV, sede_id: S1, numero: 1, items: [{ producto_id: prod(4), nombre: 'Carne de ternera (kg)', cantidad: 30, costo: 38000 }], total: 1140000, pagado: 500000, estado: 'recibida', fecha: dia(-3), vence: dia(12), recibida_at: hace(3 * 1440), nota: null, created_at: hace(4 * 1440) }];
  t.pagos_proveedor = [{ id: uid(), negocio_id: N1, compra_id: t.compras[0].id, valor: 500000, metodo: 'transferencia', fecha: dia(-3), created_at: hace(3 * 1440) }];
  const AL = 'd8400000-0000-4000-8000-000000000001';
  t.aliados = [{ id: AL, negocio_id: N1, nombre: 'Paola Influencer', telefono: '573117778899', correo: null, codigo: 'PAOLA10', descuento_pct: 10, comision_pct: 8, token_portal: 'demoaliado1', activo: true, created_at: hace(30 * 1440) }];
  t.referidos_aliado = [{ id: uid(), negocio_id: N1, aliado_id: AL, contacto_id: 'd2000000-0000-4000-8000-000000000007', cliente: 'Diana Ruiz', valor_venta: 100000, comision: 8000, estado: 'compro', created_at: hace(3000) }];
  t.ordenes_trabajo = [{ id: uid(), negocio_id: N1, numero: 1, sede_id: S1, contacto_id: 'd2000000-0000-4000-8000-000000000006', contrato_id: C1, cliente: 'Carlos Mejía', descripcion: 'Montaje del evento: carpa, 4 mesas y menú para 30', etapa: 'En proceso', responsable: 'Laura', entrega: dia(5), valor: 2400000, created_at: hace(500) }];
  t.citas.forEach((c) => Object.assign(c, { sede_id: S1, servicio_id: t.servicios[0].id, primera_visita: false, codigo_llegada: 'demollegada0001', llegada_at: null, recordatorio_at: null, origen: 'chat' }));
  const mesN1 = mensualidad('crece', t.negocio_modulos.filter((m) => m.negocio_id === N1) as never, 2);
  t.facturas_nbc = [
    { id: uid(), negocio_id: N1, concepto: 'implementacion', periodo: per(2), valor: 1000000, iva: 190000, referencia: `${MARCA.corto.toUpperCase()}-1`, url: null, estado: 'pagada', vence: per(2), pagada_at: hace(55 * 1440), created_at: hace(58 * 1440) },
    { id: uid(), negocio_id: N1, concepto: 'mensualidad', periodo: per(1), valor: 300000, iva: 57000, referencia: `${MARCA.corto.toUpperCase()}-2`, url: null, estado: 'pagada', vence: per(1), pagada_at: hace(25 * 1440), created_at: hace(28 * 1440) },
    { id: uid(), negocio_id: N1, concepto: 'mensualidad', periodo: per(0), valor: mesN1.total, iva: Math.round(mesN1.total * 0.19), clave: '', detalle: mesN1.lineas, referencia: `${MARCA.corto.toUpperCase()}-3`, url: 'https://checkout.wompi.co/l/demo', estado: 'pagada', vence: per(0), pagada_at: hace(3 * 1440), created_at: hace(5 * 1440) },
    { id: uid(), negocio_id: N2, concepto: 'implementacion', periodo: per(1), valor: 1000000, iva: 190000, referencia: `${MARCA.corto.toUpperCase()}-4`, url: null, estado: 'pagada', vence: per(1), pagada_at: hace(2 * 1440), created_at: hace(38 * 1440) },
    { id: uid(), negocio_id: N2, concepto: 'mensualidad', periodo: per(0), valor: 300000, iva: 57000, referencia: `${MARCA.corto.toUpperCase()}-5`, url: 'https://checkout.wompi.co/l/demo', estado: 'pagada', vence: per(0), pagada_at: hace(1 * 1440), created_at: hace(5 * 1440) },
    { id: uid(), negocio_id: N3, concepto: 'implementacion', periodo: per(0), valor: 490000, iva: 93100, referencia: `${MARCA.corto.toUpperCase()}-6`, url: 'https://checkout.wompi.co/l/demo', estado: 'pendiente', vence: per(-1), pagada_at: null, created_at: hace(2 * 1440) },
  ];
  t.referidos = [{ id: uid(), agencia_id: AG, empresa: 'Distribuidora del Llano SAS', contacto: 'Gerente comercial', estado: 'en_negociacion', implementacion: 12000000, mensualidad: 1500000, pct_implementacion: 20, pct_mensualidad: 15, notas: null, created_at: hace(10 * 1440) }];
  t.reportes = []; t.invitaciones = [];

  // ===== Punto de venta y asistencia (La Fogata) =====
  t.negocio_modulos.push(...['pos', 'asistencia'].map((m) => ({ negocio_id: N1, modulo: m, activo: true, precio_mensual: null, precio_implementacion: null, desde, created_at: hace(20 * 1440) })));
  Object.assign(t.sedes[0], { lat: 4.1498, lng: -73.6353, radio_m: 80, codigo_marcacion: 'demoqrcentro01' });
  Object.assign(t.sedes[1], { lat: 4.1352, lng: -73.6290, radio_m: 80, codigo_marcacion: 'demoqrbarzal01' });
  t.sedes[2].codigo_marcacion = 'demoqrbella001'; t.sedes[3].codigo_marcacion = 'demoqraurora01';
  [['Jugo natural', 'BE-01', 6500, 30], ['Gaseosa 400 ml', 'BE-02', 4000, 48], ['Cerveza nacional', 'BE-03', 5500, 60], ['Postre de natas', 'PO-01', 9000, 0]].forEach(([nombre, sku, precio, und], i) => {
    const pid = prod(20 + i);
    t.productos.push({ id: pid, negocio_id: N1, nombre, sku, categoria: String(sku).startsWith('BE') ? 'Bebidas' : 'Postres', descripcion: null, modo: 'venta', precio, costo: Math.round(Number(precio) * 0.4), stock_minimo: 5, foto_url: null, publico: true, activo: true, created_at: hace(30 * 1440) });
    if (und) t.existencias.push({ producto_id: pid, sede_id: S1, negocio_id: N1, cantidad: und, en_mantenimiento: 0 });
  });
  const TU = 'd8500000-0000-4000-8000-000000000001';
  t.pos_turnos = [{ id: TU, negocio_id: N1, sede_id: S1, base: 100000, abierto_por: DUENO, abierto_at: hace(5 * 60), cerrado_at: null, esperado: null, contado: null, diferencia: null, nota: null, created_at: hace(5 * 60) },
    { id: uid(), negocio_id: N1, sede_id: S1, base: 100000, abierto_por: DUENO, abierto_at: hace(29 * 60), cerrado_at: hace(19 * 60), cerrado_por: DUENO, esperado: 612000, contado: 610000, diferencia: -2000, nota: 'Faltó sencillo', created_at: hace(29 * 60) }];
  t.pos_ventas = [
    [[1, 2], [21, 2]], [[2, 1], [22, 2]], [[3, 1], [23, 4]], [[20, 3]],
  ].map((lin, k) => {
    const items = lin.map(([i, cantidad]) => { const p = t.productos.find((x) => x.id === prod(i))!; return { producto_id: p.id, nombre: p.nombre, precio: p.precio, cantidad }; });
    const total = items.reduce((a, i) => a + i.precio * i.cantidad, 0);
    const pagos = k === 1 ? [{ metodo: 'nequi', valor: total }] : k === 2 ? [{ metodo: 'tarjeta', valor: 60000 }, { metodo: 'efectivo', valor: total - 60000 }] : [{ metodo: 'efectivo', valor: Math.ceil(total / 50000) * 50000 }];
    const recibido = pagos.reduce((a, p) => a + p.valor, 0);
    const aplicado = pagos.map((p) => (p.metodo === 'efectivo' ? { ...p, valor: p.valor - (recibido - total) } : p));
    return { id: `d8600000-0000-4000-8000-${String(k + 1).padStart(12, '0')}`, negocio_id: N1, sede_id: S1, turno_id: TU, numero: k + 1, items, subtotal: total, descuento: 0, total, pagos, aplicado, recibido, cambio: recibido - total,
      cliente_nombre: k === 0 ? 'Mesa 4' : null, cliente_documento: null, contacto_id: null, vendedor_id: DUENO, estado: k === 3 ? 'anulada' : 'pagada', motivo_anulacion: k === 3 ? 'El cliente cambió el pedido' : null, anulada_at: k === 3 ? hace(30) : null, created_at: hace(240 - k * 50) };
  });
  t.empleados[0].documento = '1121876543'; t.empleados[1].documento = '1121334455';
  const E3 = 'd8200000-0000-4000-8000-000000000003';
  t.empleados.push({ id: E3, negocio_id: N1, sede_id: S1, nombre: 'Diana Cárdenas', documento: '1121998877', cargo: 'Cocinera', telefono: '573007778899', correo: null, salario: 2100000, tipo_contrato: 'indefinido', inicio: '2025-09-01', fin: null, activo: true, pin: '4321', created_at: hace(60 * 1440) });
  t.asistencia_config = [{ negocio_id: N1, tolerancia_min: 10, minimo_extra_min: 15, max_jornada_h: 16, exigir_ubicacion: true, max_precision_m: 100, updated_at: hace(20 * 1440) }];
  const hor: [string, number[], string, string][] = [[E1, [1, 2, 3, 4, 5], '08:00', '16:00'], [E2, [2, 3, 4, 5, 6, 0], '13:00', '21:00'], [E3, [1, 2, 3, 4, 5, 6], '10:00', '18:00']];
  t.horarios = hor.flatMap(([e, dias, inicio, fin]) => dias.map((d) => ({ id: uid(), negocio_id: N1, empleado_id: e, dia_semana: d, inicio, fin, created_at: hace(30 * 1440) })));
  t.horario_excepciones = [{ id: uid(), negocio_id: N1, empleado_id: E3, fecha: dia(2), inicio: null, fin: null, nota: 'Cita médica', created_at: hace(600) }];
  t.asistencias = []; t.horas_extra = []; t.intentos_marcacion = [];
  const hoyL = fechaLocal(Date.now());
  for (let d = -12; d <= 0; d++) for (const [e, , ,] of hor) {
    const f = sumarDias(hoyL, d), hs = t.horarios.filter((h) => h.empleado_id === e) as Horario[], tur = turnosDe(hs, [], f);
    if (!tur.length) continue;
    const k = (Math.abs(d) * 7 + e.charCodeAt(e.length - 1)) % 9;
    if (k === 8 && d < 0) continue; // una ausencia de vez en cuando
    const entrada = tur[0][0] + (k - 3) * 4 * 60e3; // llega entre 12 min antes y 20 min tarde
    const salida = tur[0][1] + (k % 3 === 0 ? 75 : k % 4 === 0 ? 40 : 5) * 60e3;
    const sedeE = t.empleados.find((x) => x.id === e)!.sede_id;
    const aid = uid();
    if (d === 0) {
      if (entrada < Date.now()) t.asistencias.push({ id: aid, negocio_id: N1, empleado_id: e, entrada: new Date(entrada).toISOString(), salida: null, sede_id: sedeE, origen: 'qr', estado: 'ok', tarde_min: Math.max(0, Math.round((entrada - tur[0][0]) / 60e3) > 10 ? Math.round((entrada - tur[0][0]) / 60e3) : 0), distancia_entrada_m: 22, created_at: new Date(entrada).toISOString() });
      continue;
    }
    const a = analizarJornada(entrada, salida, hs, [], { minimoExtra: 15, tolerancia: 10 });
    t.asistencias.push({ id: aid, negocio_id: N1, empleado_id: e, entrada: new Date(entrada).toISOString(), salida: new Date(salida).toISOString(), sede_id: sedeE, sede_salida_id: sedeE, origen: 'qr',
      estado: k === 5 && d === -2 ? 'revisar' : 'ok', motivo_revision: k === 5 && d === -2 ? 'Al borde del área de la sede (96 m)' : null, distancia_entrada_m: 10 + k * 7, distancia_salida_m: 15 + k * 5,
      programado_min: a.programado_min, trabajado_min: a.trabajado_min, tarde_min: a.tarde_min, recargo_nocturno_min: a.recargo_nocturno_min, dominical_min: a.dominical_min, en_nomina: false, created_at: new Date(entrada).toISOString() });
    if (a.extra_total_min > 0) {
      const decidida = d < -3;
      t.horas_extra.push({ id: uid(), negocio_id: N1, empleado_id: e, asistencia_id: aid, fecha: f, detectadas_min: a.extra_total_min, diurna_min: a.extra_diurna_min, nocturna_min: a.extra_nocturna_min, diurna_dom_min: a.extra_diurna_dom_min, nocturna_dom_min: a.extra_nocturna_dom_min,
        aprobadas_min: decidida ? a.extra_total_min : null, aprobado: decidida ? { extra_diurna_min: a.extra_diurna_min, extra_nocturna_min: a.extra_nocturna_min, extra_diurna_dom_min: a.extra_diurna_dom_min, extra_nocturna_dom_min: a.extra_nocturna_dom_min } : null,
        estado: decidida ? 'aprobada' : 'pendiente', decidido_por: decidida ? DUENO : null, decidido_at: decidida ? hace(-d * 1440 - 600) : null, nota: null, en_nomina: false, created_at: new Date(salida).toISOString() });
    }
  }
  t.intentos_marcacion = [{ id: uid(), negocio_id: N1, sede_id: S2, empleado_id: E2, motivo: 'ubicacion', detalle: 'Estás a 640 m de la sede; debes estar a menos de 80 m', distancia_m: 640, created_at: hace(26 * 60 + 5) },
    { id: uid(), negocio_id: N1, sede_id: S1, empleado_id: E1, motivo: 'pin', detalle: 'PIN incorrecto', distancia_m: null, created_at: hace(3 * 1440) }];

  // ===== Recordatorios de pago (La Fogata) =====
  t.negocio_modulos.push({ negocio_id: N1, modulo: 'cobranza', activo: true, precio_mensual: null, precio_implementacion: null, desde, created_at: hace(20 * 1440) });
  t.pagos_pendientes = ([['6', 'Saldo del evento para 30 personas', 1200000, 2], ['7', 'Pedido de almuerzos de la semana', 180000, -9], ['1', 'Reserva del sábado', 90000, 12]] as [string, string, number, number][])
    .map(([c, concepto, valor, d]) => ({ id: uid(), negocio_id: N1, contacto_id: `d2000000-0000-4000-8000-${c.padStart(12, '0')}`, concepto, valor, vence: dia(d), estado: 'pendiente', autorizado_at: hace(10 * 1440), aviso_previo_at: d < 0 ? hace(12 * 1440) : null, aviso_vencido_at: d < 0 ? hace(8 * 1440) : null, avisos_vencido: d < 0 ? 1 : 0, pagado_at: null, user_id: DUENO, created_at: hace(15 * 1440) }));

  // ===== Lotes y comisiones (Altos del Llano) =====
  const N4 = 'd1000000-0000-4000-8000-000000000004', S5 = 'd6000000-0000-4000-8000-000000000005', PL = 'da000000-0000-4000-8000-000000000001';
  t.negocios.push({ ...base, id: N4, nombre: 'Altos del Llano Lotes', sector: 'servicios', plan: 'crece', estado: 'activo', agente_nombre: 'Mariana', agente_activo: true, wa_numero: '+57 312 555 0404', phone_number_id: 'demo4', google_refresh_token: null, pasarela: null, created_at: hace(80 * 1440) });
  t.miembros.push({ user_id: DUENO, agencia_id: null, negocio_id: N4, rol: 'dueno' });
  t.sedes.push({ id: S5, negocio_id: N4, nombre: 'Sala de ventas', direccion: 'Vía Acacías km 3, Villavicencio', telefono: null, principal: true, activa: true, codigo_marcacion: 'demoqraltos001', created_at: hace(80 * 1440) });
  t.negocio_modulos.push(...['lotes', 'aliados', 'contratos', 'caja'].map((m) => ({ negocio_id: N4, modulo: m, activo: true, precio_mensual: null, precio_implementacion: null, desde, created_at: hace(70 * 1440) })));
  t.proyectos_lotes = [{ id: PL, negocio_id: N4, sede_id: S5, nombre: 'Altos del Llano', ubicacion: 'Vía Acacías, a 10 minutos de Villavicencio', descripcion: 'Lotes campestres con vías internas, agua y energía.', matricula: '230-000000', notaria: 'Segunda de Villavicencio', plano: null, separacion: 1000000, inicial_pct: 30, cuotas_max: 24, interes_mensual_pct: 0, publico: true, created_at: hace(75 * 1440) }];
  t.lotes = [];
  const lid = (i: number) => `db000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  for (let i = 0; i < 30; i++) {
    const manzana = 'ABC'[Math.floor(i / 10)], numero = String((i % 10) + 1), area = 120 + (i % 3) * 15;
    t.productos.push({ id: lid(i), negocio_id: N4, nombre: `Lote ${manzana}-${numero} · Altos del Llano`, sku: null, categoria: 'Altos del Llano', descripcion: `${area} m²`, modo: 'venta', precio: area * 400000, costo: 0, stock_minimo: 0, foto_url: null, publico: true, activo: true, created_at: hace(70 * 1440) });
    t.lotes.push({ producto_id: lid(i), negocio_id: N4, proyecto_id: PL, manzana, numero, area_m2: area, linderos: null, matricula: null, poligono: null, bloqueado: i === 29, created_at: hace(70 * 1440) });
  }
  const V1 = 'dc000000-0000-4000-8000-000000000001', V2 = 'dc000000-0000-4000-8000-000000000002';
  t.aliados.push({ id: V1, negocio_id: N4, nombre: 'Paula Moreno', telefono: '573201110001', correo: null, codigo: 'PAULA', descuento_pct: 0, comision_pct: 5, token_portal: 'demovendedor1', activo: true, created_at: hace(70 * 1440) },
    { id: V2, negocio_id: N4, nombre: 'Iván Castro', telefono: '573201110002', correo: null, codigo: 'IVAN', descuento_pct: 0, comision_pct: 4, token_portal: 'demovendedor2', activo: true, created_at: hace(70 * 1440) });
  t.reglas_comision = [{ id: uid(), negocio_id: N4, proyecto_id: PL, aliado_id: V2, tipo: 'pct', valor: 4, liberacion: { tipo: 'hitos', hitos: [{ pagado: 30, libera: 50 }, { pagado: 100, libera: 100 }] }, created_at: hace(60 * 1440) }];
  t.ventas_lote = []; t.cuotas_lote = []; t.comisiones_lote = []; t.liquidaciones_comision = []; t.liquidacion_items = []; t.lotes_config = [];
  // [lote, comprador, vendedor, hace cuántos días, cuotas ya pagadas, estado]
  ([[2, 'Rosa Elena Díaz', V1, 65, 3, 'activa'], [7, 'Hernán Parra', V2, 70, 2, 'activa'], [14, 'Yenny Molina', V1, 40, 9, 'pagada'], [21, 'Óscar Beltrán', V2, 3, 1, 'separada']] as [number, string, string, number, number, string][]).forEach(([i, cliente, vend, d, pagas, estado], k) => {
    const vid = `dd000000-0000-4000-8000-${String(k + 1).padStart(12, '0')}`, cid = `de000000-0000-4000-8000-${String(k + 1).padStart(12, '0')}`, kid = `d2000000-0000-4000-8000-${String(900 + k)}00000000`;
    const precio = Number(t.productos.find((p) => p.id === lid(i))!.precio), f0 = dia(-d);
    const plan = planCuotas({ precio, separacion: 1000000, inicial: precio * 0.3, cuotas: estado === 'pagada' ? 1 : 24, interesPct: 0, hoy: f0, fechaInicial: sumarDias(f0, 10), primeraCuota: sumarMeses(f0, 1) });
    t.contactos.push({ id: kid, negocio_id: N4, canal: 'whatsapp', wa_id: `5731555600${10 + k}`, nombre: cliente, temperatura: 'caliente', etapa: estado === 'separada' ? 'negociando' : 'ganado', en_humano: false, origen: 'vendedor', aliado_id: vend, comercial: true, consentimiento_at: hace(d * 1440), ultimo_mensaje_at: hace(d * 60), created_at: hace(d * 1440 + 900), notas: null, valor_venta: precio });
    t.contratos.push({ id: cid, negocio_id: N4, numero: k + 1, sede_id: S5, contacto_id: kid, plantilla_id: null, cliente_nombre: cliente, cliente_documento: null, cliente_telefono: `5731555600${10 + k}`, cliente_correo: null, detalle: `Lote, Altos del Llano`, valor: precio, cuerpo: `PROMESA DE COMPRAVENTA N.º ${k + 1}`, clausulas: [], estado: estado === 'separada' ? 'enviado' : 'firmado', token_firma: `demopromesa${k + 1}`, firma_png: null, firmado_at: estado === 'separada' ? null : hace((d - 5) * 1440), firmado_ip: null, created_at: hace(d * 1440) });
    t.ventas_lote.push({ id: vid, negocio_id: N4, numero: k + 1, lote_id: lid(i), contacto_id: kid, contrato_id: cid, venta_id: null, cliente_nombre: cliente, precio_lista: precio, descuento: 0, precio, total: precio, interes_mensual_pct: 0, fecha_escritura: null, estado, separada_hasta: sumarDias(f0, 8), motivo_anulacion: null, anulada_at: null, user_id: null, created_at: hace(d * 1440) });
    plan.forEach((c, j) => {
      t.cuotas_lote.push({ id: uid(), negocio_id: N4, venta_id: vid, ...c, aviso_previo_at: null, aviso_mora_at: null });
      if (j < pagas) t.abonos.push({ id: uid(), negocio_id: N4, contrato_id: cid, valor: c.valor, metodo: 'transferencia', fecha: c.vence > hoy ? hoy : c.vence, nota: null, created_at: hace(60) });
    });
    const pct = vend === V1 ? 5 : 4, liberacion = vend === V1 ? { tipo: 'proporcional' } : t.reglas_comision[0].liberacion;
    t.comisiones_lote.push({ id: uid(), negocio_id: N4, venta_id: vid, aliado_id: vend, valor: Math.round(precio * pct / 100), detalle: `${pct} %, ${textoLiberacion(liberacion)}`, liberacion, created_at: hace(d * 1440) });
  });
  const ocupados = new Set(t.ventas_lote.map((x) => x.lote_id));
  t.lotes.forEach((l) => t.existencias.push({ producto_id: l.producto_id, sede_id: S5, negocio_id: N4, cantidad: ocupados.has(l.producto_id) ? 0 : 1, en_mantenimiento: 0 }));
  // Un negocio de alquiler de vestidos: fechas, garantías, lavandería, catálogos y facturación
  const N5 = 'd1000000-0000-4000-8000-000000000005', S6 = 'd6000000-0000-4000-8000-000000000006', S7 = 'd6000000-0000-4000-8000-000000000007';
  t.negocios.push({ ...base, id: N5, nombre: 'Casa Violeta Vestidos', sector: 'tienda', plan: 'responde', estado: 'activo', agente_nombre: 'Violeta', agente_activo: true, wa_numero: '+57 313 555 0505', phone_number_id: 'demo5', google_refresh_token: null, pasarela: null, created_at: hace(80 * 1440) });
  t.miembros.push({ user_id: DUENO, agencia_id: null, negocio_id: N5, rol: 'dueno' });
  t.negocio_modulos.push(...['inventario', 'alquiler', 'catalogos', 'contratos', 'facturacion', 'caja'].map((m) => ({ negocio_id: N5, modulo: m, activo: true, precio_mensual: null, precio_implementacion: null, desde, created_at: hace(70 * 1440) })));
  t.sedes.push({ id: S6, negocio_id: N5, nombre: 'Centro', direccion: 'Calle 38 #32-10, Villavicencio', telefono: null, principal: true, activa: true, codigo_marcacion: 'demoqrviole001', created_at: hace(80 * 1440) },
    { id: S7, negocio_id: N5, nombre: 'Norte', direccion: 'Avenida 40 #15-20, Villavicencio', telefono: null, principal: false, activa: true, codigo_marcacion: 'demoqrviole002', created_at: hace(80 * 1440) });
  const vid = (i: number) => `db500000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  ([['Vestido Aurora', '15 años', 'Princesas 2027', '8', 'Rosado', '#e79ab5', 380000, S6], ['Vestido Celeste', '15 años', 'Princesas 2027', '10', 'Azul', '#7fa8d9', 420000, S6], ['Vestido Esmeralda', 'Gala', 'Noche', '12', 'Verde', '#3f8f74', 260000, S6], ['Vestido Rubí', 'Gala', 'Noche', '10', 'Rojo', '#b63a4a', 240000, S7],
    ['Vestido Perla', 'Novia', 'Novias', '8', 'Blanco', '#e8dfd2', 750000, S6], ['Vestido Lavanda', '15 años', 'Princesas 2027', '6', 'Lila', '#a98bd0', 390000, S7], ['Vestido Medianoche', 'Gala', 'Noche', '14', 'Negro', '#33333d', 250000, S7], ['Vestido Champaña', 'Novia', 'Novias', '12', 'Champaña', '#d9bf98', 690000, S6]] as [string, string, string, string, string, string, number, string][])
    .forEach(([nombre, categoria, coleccion, talla, color, tono, precio, sede], i) => {
      t.productos.push({ id: vid(i), negocio_id: N5, nombre, sku: `V-${String(i + 1).padStart(3, '0')}`, categoria, coleccion, talla, color, descripcion: 'Corte princesa con cierre ajustable. Incluye ajuste de largo.', modo: 'alquiler', precio, costo: 0, stock_minimo: 0, foto_url: vestido(tono), fotos: [], publico: true, activo: true, created_at: hace(70 * 1440) });
      t.existencias.push({ producto_id: vid(i), sede_id: sede, negocio_id: N5, cantidad: 1, en_mantenimiento: 0 });
    });
  t.alquiler_config = [{ negocio_id: N5, dias_antes: 1, dias_lavanderia: 2, multa_dia: 40000, garantia: 200000, plantilla_id: null }];
  t.alquileres = []; t.alquiler_pagos = [];
  // [vestido, cliente, evento (días desde hoy), estado, abono, garantía recibida, arreglos]
  ([[0, 'Mariana Torres', 1, 'reservado', 380000, 0, null], [2, 'Lucía Barrera', -3, 'entregado', 260000, 200000, null], [4, 'Paola Quintero', 9, 'reservado', 400000, 0, 'Subir el ruedo 3 cm'], [5, 'Camila Rincón', -4, 'devuelto', 390000, 200000, null], [3, 'Sandra Vélez', 0, 'entregado', 240000, 200000, null]] as [number, string, number, string, number, number, string | null][])
    .forEach(([i, cliente, ev, estado, abono, garantia, arreglos], k) => {
      const aid = `df000000-0000-4000-8000-${String(k + 1).padStart(12, '0')}`, x = t.productos.find((y) => y.id === vid(i))!, sede = t.existencias.find((e) => e.producto_id === vid(i))!.sede_id;
      t.alquileres.push({ id: aid, negocio_id: N5, numero: k + 1, sede_id: sede, contacto_id: null, contrato_id: null, cliente_nombre: cliente, cliente_documento: `11212233${k}4`, cliente_telefono: `573135550${600 + k}`, cliente_correo: 'cliente@example.com', ocasion: x.categoria, fecha_evento: dia(ev), entrega: dia(ev - 1), devolucion: dia(ev + 1), valor: x.precio, garantia: 200000, medidas: null, arreglos, arreglos_estado: arreglos ? 'pendiente' : 'ninguno', nota: null, estado,
        entregado_at: estado === 'reservado' ? null : hace((1 - ev) * 1440), recibe_nombre: estado === 'reservado' ? null : cliente, recibe_documento: null, entrega_nota: null, entrega_firma: null, devuelto_el: estado === 'devuelto' ? dia(ev + 1) : null, devolucion_nota: null, multa: 0, dano: 0, motivo_cancelacion: null, created_at: hace(12 * 1440) });
      t.reservas_articulo.push({ id: uid(), negocio_id: N5, producto_id: x.id, sede_id: sede, contacto_id: null, cliente, desde: dia(ev - 2), hasta: dia(ev + 3), cantidad: 1, precio: x.precio, estado: estado === 'devuelto' ? 'lavanderia' : estado, contrato_id: null, alquiler_id: aid, created_at: hace(12 * 1440) });
      t.alquiler_pagos.push({ id: uid(), negocio_id: N5, alquiler_id: aid, tipo: 'abono', valor: abono, metodo: 'transferencia', fecha: dia(-12), nota: null, created_at: hace(12 * 1440) });
      if (garantia) t.alquiler_pagos.push({ id: uid(), negocio_id: N5, alquiler_id: aid, tipo: 'garantia', valor: garantia, metodo: 'efectivo', fecha: dia(ev - 1), nota: null, created_at: hace(1440) });
    });
  t.catalogos = [{ id: uid(), negocio_id: N5, token: 'demoquince01', nombre: 'Vestidos de 15 años', descripcion: 'Colección Princesas 2027', categorias: ['15 años'], colecciones: [], modo: 'alquiler', sede_id: null, con_precios: true, activo: true, created_at: hace(30 * 1440) },
    { id: uid(), negocio_id: N5, token: 'demogala0002', nombre: 'Gala y novias', descripcion: 'Precios en la asesoría', categorias: ['Gala', 'Novia'], colecciones: [], modo: null, sede_id: null, con_precios: false, activo: true, created_at: hace(20 * 1440) }];
  t.matias_config = [{ negocio_id: N5, activo: true, ambiente: 'pruebas', token: null, token_vence: null, empresa_uuid: null, resolucion: '18760000001', prefijo: 'FE', desde: 1, hasta: 1000, siguiente: 2, resolucion_vence: dia(300), nota_resolucion: null, nota_prefijo: 'NC', nota_siguiente: 1, certificado_vence: dia(20), cupo_mes: 50 }];
  const F1 = uid(), linea = (i: number) => [{ codigo: t.productos.find((y) => y.id === vid(i))!.sku, descripcion: `Alquiler ${t.productos.find((y) => y.id === vid(i))!.nombre}`, cantidad: 1, precio: t.productos.find((y) => y.id === vid(i))!.precio, iva: false }];
  t.matias_envios = [{ documento_id: F1, negocio_id: N5, nota: false, prefijo: 'FE', consecutivo: 1, created_at: hace(30) }];
  t.documentos_electronicos.push({ id: F1, negocio_id: N5, tipo: 'factura', proveedor: 'matias', tercero_tipo: 'cedula', contrato_id: null, alquiler_id: 'df000000-0000-4000-8000-000000000004', referencia_id: null, tercero_nombre: 'Camila Rincón', tercero_documento: '1121223334', tercero_correo: 'cliente@example.com', items: linea(5), total: 390000, estado: 'aceptado', siigo_id: null, numero: 'FE1', cufe: 'ejemplo-sin-validez', pdf_url: null, qr_url: null, error: null, enviado_at: hace(30), created_at: hace(40) },
    { id: uid(), negocio_id: N5, tipo: 'factura', proveedor: 'siigo', tercero_tipo: 'cedula', contrato_id: null, alquiler_id: 'df000000-0000-4000-8000-000000000001', referencia_id: null, tercero_nombre: 'Mariana Torres', tercero_documento: '1121223304', tercero_correo: 'cliente@example.com', items: linea(0), total: 380000, estado: 'borrador', siigo_id: null, numero: null, cufe: null, pdf_url: null, qr_url: null, error: null, enviado_at: null, created_at: hace(10) });
  return t;
}

const g = globalThis as unknown as { __demo?: Record<string, Fila[]> };
const tablas = () => (g.__demo ??= datos());
const USUARIOS: Record<string, string> = { [YO]: 'equipo@demo.co', 'd9000000-0000-4000-8000-000000000002': 'dueno@lafogata.co', 'd9000000-0000-4000-8000-000000000003': 'laura@lafogata.co' };

/** Une relaciones del select, por ejemplo "negocio:negocios(nombre, plan)". */
function unir(fila: Fila, select: string): Fila {
  const out = { ...fila };
  for (const m of select.matchAll(/(\w+):(\w+)\(([^)]*)\)/g)) {
    const [, alias, tabla] = m;
    out[alias] = (tablas()[tabla] ?? []).find((r) => r.id === fila[`${alias}_id`]) ?? null;
  }
  return out;
}

class Consulta implements PromiseLike<{ data: any; error: any; count: number | null }> {
  private filtros: ((f: Fila) => boolean)[] = [];
  private orden: [string, boolean][] = [];
  private tope?: number;
  private modo: 'leer' | 'insertar' | 'actualizar' | 'borrar' = 'leer';
  private cambios: any;
  private sel = '*';
  private conteo = false; private cabeza = false; private uno: '' | 'single' | 'maybe' = '';
  constructor(private tabla: string) {}
  select(s = '*', o?: { count?: string; head?: boolean }) { this.sel = s; this.conteo = !!o?.count; this.cabeza = !!o?.head; return this; }
  insert(v: any) { this.modo = 'insertar'; this.cambios = v; return this; }
  upsert(v: any) { return this.insert(v); }
  update(v: any) { this.modo = 'actualizar'; this.cambios = v; return this; }
  delete() { this.modo = 'borrar'; return this; }
  private f(fn: (f: Fila) => boolean) { this.filtros.push(fn); return this; }
  eq(c: string, v: any) { return this.f((r) => r[c] === v); }
  neq(c: string, v: any) { return this.f((r) => r[c] !== v); }
  in(c: string, v: any[]) { return this.f((r) => v.includes(r[c])); }
  is(c: string, v: any) { return this.f((r) => (r[c] ?? null) === v); }
  not(c: string, op: string, v: any) { return this.f((r) => (op === 'is' ? (r[c] ?? null) !== v : r[c] !== v)); }
  gte(c: string, v: any) { return this.f((r) => r[c] != null && r[c] >= v); }
  gt(c: string, v: any) { return this.f((r) => r[c] != null && r[c] > v); }
  lte(c: string, v: any) { return this.f((r) => r[c] != null && r[c] <= v); }
  lt(c: string, v: any) { return this.f((r) => r[c] != null && r[c] < v); }
  like(c: string, p: string) { const re = new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$'); return this.f((r) => re.test(String(r[c] ?? ''))); }
  ilike(c: string, p: string) { return this.like(c, p); }
  match(o: Fila) { return this.f((r) => Object.entries(o).every(([k, v]) => r[k] === v)); }
  order(c: string, o?: { ascending?: boolean }) { this.orden.push([c, o?.ascending !== false]); return this; }
  limit(n: number) { this.tope = n; return this; }
  range(_desde: number, b: number) { this.tope = b + 1; return this; }
  single() { this.uno = 'single'; return this; }
  maybeSingle() { this.uno = 'maybe'; return this; }
  then<A, B>(ok?: ((v: { data: any; error: any; count: number | null }) => A | PromiseLike<A>) | null, mal?: ((e: any) => B | PromiseLike<B>) | null) {
    return Promise.resolve(this.correr()).then(ok, mal);
  }
  private correr() {
    const t = (tablas()[this.tabla] ??= []);
    let filas: Fila[];
    if (this.modo === 'insertar') {
      const nuevas = (Array.isArray(this.cambios) ? this.cambios : [this.cambios]).map((v: Fila) => ({ id: uid(), created_at: new Date().toISOString(), ...(this.tabla === 'contactos' ? { temperatura: 'frio', etapa: 'nuevo', en_humano: false } : {}), ...v }));
      t.push(...nuevas); filas = nuevas;
    } else {
      filas = t.filter((r) => this.filtros.every((fn) => fn(r)));
      if (this.modo === 'actualizar') filas.forEach((r) => Object.assign(r, this.cambios));
      if (this.modo === 'borrar') { tablas()[this.tabla] = t.filter((r) => !filas.includes(r)); }
    }
    for (const [c, asc] of [...this.orden].reverse()) filas = [...filas].sort((a, b) => ((a[c] ?? '') > (b[c] ?? '') ? 1 : (a[c] ?? '') < (b[c] ?? '') ? -1 : 0) * (asc ? 1 : -1));
    const count = this.conteo ? filas.length : null;
    if (this.tope !== undefined) filas = filas.slice(0, this.tope);
    const salida = filas.map((r) => unir(r, this.sel));
    if (this.cabeza) return { data: null, error: null, count };
    if (this.uno) return { data: salida[0] ?? null, error: !salida[0] && this.uno === 'single' ? { message: 'No encontrado' } : null, count };
    return { data: this.modo === 'leer' || this.sel !== '*' || true ? salida : null, error: null, count };
  }
}

/** En la demo se entra como dueño de La Fogata (cliente) o como administrador de la plataforma. */
export const DUENO_DEMO = 'd9000000-0000-4000-8000-000000000002';
export const NEGOCIO_DEMO = N1;

export function clienteDemo(rol: 'cliente' | 'admin' = 'cliente'): any {
  const id = rol === 'admin' ? YO : DUENO_DEMO;
  const usuario = { id, email: USUARIOS[id] };
  return {
    from: (tabla: string) => new Consulta(tabla),
    rpc: async (nombre: string, a: { p_negocio: string }) => {
      if (nombre === 'nbc_borrar_tiktok') {
        const t = tablas(), suyos = t.contactos.filter((c) => c.negocio_id === a.p_negocio && c.canal === 'tiktok');
        const ids = new Set(suyos.map((c) => c.id));
        t.mensajes = t.mensajes.filter((m) => !ids.has(m.contacto_id));
        suyos.forEach((c) => Object.assign(c, { wa_id: `borrado:${c.id}`, nombre: 'Cliente de TikTok', notas: null, motivo_humano: null, ia_sugerencia: null }));
      }
      return { data: null, error: null };
    },
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), remove: async () => ({ data: [], error: null }), getPublicUrl: () => ({ data: { publicUrl: vestido('#c9a0c9') } }) }) },
    auth: {
      getUser: async () => ({ data: { user: usuario }, error: null }),
      signOut: async () => ({ error: null }),
      exchangeCodeForSession: async () => ({ data: {}, error: null }),
      signInWithOtp: async () => ({ data: {}, error: null }),
      signInWithPassword: async () => ({ data: {}, error: null }),
      updateUser: async () => ({ data: {}, error: null }),
      admin: {
        getUserById: async (id: string) => ({ data: { user: { id, email: USUARIOS[id] ?? 'equipo@demo.co' } }, error: null }),
        listUsers: async () => ({ data: { users: Object.entries(USUARIOS).map(([id, email]) => ({ id, email })) }, error: null }),
        createUser: async ({ email }: { email: string }) => { const id = uid(); USUARIOS[id] = email; return { data: { user: { id, email } }, error: null }; },
        inviteUserByEmail: async (email: string) => { const id = uid(); USUARIOS[id] = email; return { data: { user: { id, email } }, error: null }; },
      },
    },
  };
}
