// Modo demo: si no hay Supabase configurado, la app funciona con datos de ejemplo en memoria
// para poder ver el panel, los chats, las conexiones y la administración. Nada sale a WhatsApp ni a Meta.
/* eslint-disable @typescript-eslint/no-explicit-any */

export const DEMO = !process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.DEMO === '1';

type Fila = Record<string, any>;
const AG = '00000000-0000-0000-0000-0000000000a1';
const N1 = 'd1000000-0000-4000-8000-000000000001', N2 = 'd1000000-0000-4000-8000-000000000002', N3 = 'd1000000-0000-4000-8000-000000000003';
const YO = 'd9000000-0000-4000-8000-000000000001';
let sec = 0;
const uid = () => `d5${String(++sec).padStart(6, '0')}-0000-4000-8000-${String(Date.now() % 1e12).padStart(12, '0')}`;
const hace = (min: number) => new Date(Date.now() - min * 60e3).toISOString();

function datos(): Record<string, Fila[]> {
  const t: Record<string, Fila[]> = {};
  t.agencias = [{ id: AG, nombre: 'Neuro Business Center', logo_url: null, color_primario: '#c2a476', color_secundario: '#e3cfa9', whatsapp_soporte: '573000000000', fondo_pauta_pct: 10,
    videos: [
      { tema: 'Empezar', titulo: 'Cómo conectar tu WhatsApp en 5 minutos', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { tema: 'Empezar', titulo: 'Llenar el formulario guiado', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { tema: 'CRM', titulo: 'Tomar una conversación y devolverla al agente', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
    ], created_at: hace(90 * 1440) }];
  const base = { agencia_id: AG, wa_token: 'demo', page_token: null, coexistencia: true, humano_nombre: 'Laura', humano_whatsapp: '573001112233', aviso_privacidad: null,
    pausado_por_cartera: false, agenda: { duracion_min: 60, dias: [1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '18:00' }, google_calendario: 'primary', ultimo_mensaje_at: hace(4) };
  t.negocios = [
    { ...base, id: N1, nombre: 'Restaurante La Fogata', sector: 'restaurante', plan: 'vende', estado: 'activo', agente_nombre: 'Sofía', agente_activo: true, wa_numero: '+57 310 555 0101', phone_number_id: 'demo1',
      fb_page_id: 'p1', ig_id: 'ig1', page_token: 'demo', google_refresh_token: 'demo', pasarela: 'wompi', pasarela_llave: 'demo', created_at: hace(60 * 1440) },
    { ...base, id: N2, nombre: 'Clínica Bella Piel', sector: 'salud', plan: 'crece', estado: 'activo', agente_nombre: 'Valentina', agente_activo: true, wa_numero: '+57 311 555 0202', phone_number_id: 'demo2',
      fb_page_id: 'p2', ig_id: 'ig2', page_token: 'demo', google_refresh_token: 'demo', pasarela: 'bold', pasarela_llave: 'demo', meta_ads_cuenta: 'act_1', created_at: hace(40 * 1440) },
    { ...base, id: N3, nombre: 'Tienda Aurora', sector: 'tienda', plan: 'responde', estado: 'formulario', agente_nombre: 'Asistente', agente_activo: false, wa_numero: null, phone_number_id: null, wa_token: null,
      google_refresh_token: null, pasarela: null, created_at: hace(2 * 1440) },
  ];
  t.miembros = [{ user_id: YO, agencia_id: AG, negocio_id: null, rol: 'admin_agencia' }, { user_id: 'd9000000-0000-4000-8000-000000000002', agencia_id: null, negocio_id: N1, rol: 'dueno' },
    { user_id: 'd9000000-0000-4000-8000-000000000003', agencia_id: null, negocio_id: N1, rol: 'equipo' }];
  t.instrucciones_base = [{ id: uid(), agencia_id: AG, version: 1, activa: true, contenido: 'Metodología de neuroventas de NBC (ejemplo).\n1. Conecta con la emoción antes del precio.\n2. Haz una pregunta a la vez.\n3. Ofrece dos opciones, nunca una sola.\n4. Cierra con un siguiente paso concreto.', created_at: hace(30 * 1440) }];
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
    ['Carlos Mejía', 'whatsapp', 'caliente', 'negociando', '573145550006', 12, [['c', 'Necesito hablar con alguien para un evento de 30 personas'], ['a', 'Claro, Carlos. Ya le aviso a Laura para que te escriba en unos minutos.'], ['h', 'Hola Carlos, soy Laura. Con gusto te ayudo con el evento. ¿Qué fecha tienes en mente?']], { en_humano: true, motivo_humano: 'Evento de 30 personas', asignado_a: 'd9000000-0000-4000-8000-000000000003' }],
    ['Diana Ruiz', 'whatsapp', 'tibio', 'ganado', '573155550007', 3000, [['c', 'Quiero pedir una picada'], ['a', '¡Hola Diana! La picada familiar vale $95.000. ¿A qué dirección te la envío?'], ['c', 'Calle 35 #20-15'], ['a', 'Perfecto, llega en unos 40 minutos.']], { valor_venta: 100000 }],
    ['Sebastián Torres', 'whatsapp', 'frio', 'conversando', '573165550008', 4000, [['c', '🎤 (nota de voz) Hola, ¿tienen parqueadero?'], ['a', '🔊 Sí, tenemos parqueadero gratis para clientes.']]],
  ];
  chats.forEach(([nombre, canal, temp, etapa, wa, min, conv, extra], i) => {
    const id = `d2000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
    t.contactos.push({ id, negocio_id: N1, canal, wa_id: wa, nombre, temperatura: temp, etapa, en_humano: false, origen: 'organico', comercial: i % 2 === 0, consentimiento_at: hace(min + 10), ultimo_mensaje_at: hace(min), created_at: hace(min + 20), notas: null, ...extra });
    conv.forEach(([q, texto], j) => t.mensajes.push({ id: uid(), negocio_id: N1, contacto_id: id, direccion: q === 'c' ? 'entrante' : 'saliente', autor: { c: 'cliente', a: 'agente', h: 'humano', s: 'sistema' }[q], tipo: texto.startsWith('🎤') || texto.startsWith('🔊') ? 'audio' : 'texto', texto, created_at: hace(min + (conv.length - j) * 2 - (q === 'c' ? 0 : 1.9)) }));
    if (etapa === 'ganado') t.ventas.push({ id: uid(), negocio_id: N1, contacto_id: id, valor: extra?.valor_venta ?? 0, por: 'agente', recuperada: i === 6, created_at: hace(min) });
  });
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
  t.alertas = [{ id: uid(), negocio_id: N1, tipo: 'cliente_caliente', detalle: 'Cliente caliente: Camila Rojas (+573105550001). Quiere mesa para 6 el sábado.', atendida: false, created_at: hace(6) },
    { id: uid(), negocio_id: N1, tipo: 'venta', detalle: 'Pago recibido: $83.000 de Andrés Gómez (Mamona para 2 + domicilio).', atendida: false, created_at: hace(25) },
    { id: uid(), negocio_id: N1, tipo: 'humano', detalle: 'Carlos Mejía (+573145550006) necesita una persona: evento de 30 personas.', atendida: false, created_at: hace(12) },
    { id: uid(), negocio_id: N3, tipo: 'cliente_nuevo', detalle: 'Cliente nuevo: Tienda Aurora (responde).', atendida: false, created_at: hace(2 * 1440) }];
  t.tickets = [{ id: uid(), negocio_id: N1, asunto: 'Cambiar precio de la mamona', detalle: 'Subió a $82.000', canal: 'asistente', prioridad: 'normal', estado: 'en_proceso', primera_respuesta_at: hace(100), resuelto_at: null, created_at: hace(200) },
    { id: uid(), negocio_id: N2, asunto: 'Conectar Instagram nuevo', detalle: null, canal: 'panel', prioridad: 'normal', estado: 'resuelto', primera_respuesta_at: hace(3000), resuelto_at: hace(2900), created_at: hace(3100) }];
  t.campanas = [{ id: uid(), negocio_id: N1, nombre: 'Recuperar interesados de noviembre', plantilla: 'promo_regreso', filtro: { etapas: ['interesado'], temperaturas: [] }, enviados: 18, respondieron: 0, enviada_at: hace(5 * 1440), created_at: hace(5 * 1440) },
    { id: uid(), negocio_id: N1, nombre: 'Navidad: menú especial', plantilla: 'menu_navidad', filtro: { etapas: ['ganado'], temperaturas: [] }, enviados: 0, respondieron: 0, enviada_at: null, created_at: hace(60) }];
  const mes = new Date(); const per = (m: number) => new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() - m, 1)).toISOString().slice(0, 10);
  t.facturas_nbc = [
    { id: uid(), negocio_id: N1, concepto: 'implementacion', periodo: per(2), valor: 890000, iva: 169100, referencia: 'NBC-1', url: null, estado: 'pagada', vence: per(2), pagada_at: hace(55 * 1440), created_at: hace(58 * 1440) },
    { id: uid(), negocio_id: N1, concepto: 'mensualidad', periodo: per(1), valor: 299000, iva: 56810, referencia: 'NBC-2', url: null, estado: 'pagada', vence: per(1), pagada_at: hace(25 * 1440), created_at: hace(28 * 1440) },
    { id: uid(), negocio_id: N1, concepto: 'mensualidad', periodo: per(0), valor: 299000, iva: 56810, referencia: 'NBC-3', url: 'https://checkout.wompi.co/l/demo', estado: 'pagada', vence: per(0), pagada_at: hace(3 * 1440), created_at: hace(5 * 1440) },
    { id: uid(), negocio_id: N2, concepto: 'implementacion', periodo: per(1), valor: 1890000, iva: 359100, referencia: 'NBC-4', url: null, estado: 'pagada', vence: per(1), pagada_at: hace(2 * 1440), created_at: hace(38 * 1440) },
    { id: uid(), negocio_id: N2, concepto: 'mensualidad', periodo: per(0), valor: 890000, iva: 169100, referencia: 'NBC-5', url: 'https://checkout.wompi.co/l/demo', estado: 'pagada', vence: per(0), pagada_at: hace(1 * 1440), created_at: hace(5 * 1440) },
    { id: uid(), negocio_id: N3, concepto: 'implementacion', periodo: per(0), valor: 490000, iva: 93100, referencia: 'NBC-6', url: 'https://checkout.wompi.co/l/demo', estado: 'pendiente', vence: per(-1), pagada_at: null, created_at: hace(2 * 1440) },
  ];
  t.referidos = [{ id: uid(), agencia_id: AG, empresa: 'Distribuidora del Llano SAS', contacto: 'Gerente comercial', estado: 'en_negociacion', implementacion: 12000000, mensualidad: 1500000, pct_implementacion: 20, pct_mensualidad: 15, notas: null, created_at: hace(10 * 1440) }];
  t.reportes = []; t.invitaciones = [];
  return t;
}

const g = globalThis as unknown as { __demo?: Record<string, Fila[]> };
const tablas = () => (g.__demo ??= datos());
const USUARIOS: Record<string, string> = { [YO]: 'nbc@demo.co', 'd9000000-0000-4000-8000-000000000002': 'dueno@lafogata.co', 'd9000000-0000-4000-8000-000000000003': 'laura@lafogata.co' };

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
  range(a: number, b: number) { this.tope = b + 1; return this; }
  single() { this.uno = 'single'; return this; }
  maybeSingle() { this.uno = 'maybe'; return this; }
  then<A, B>(ok?: ((v: { data: any; error: any; count: number | null }) => A | PromiseLike<A>) | null, mal?: ((e: any) => B | PromiseLike<B>) | null) {
    return Promise.resolve(this.correr()).then(ok, mal);
  }
  private correr() {
    const t = (tablas()[this.tabla] ??= []);
    let filas: Fila[];
    if (this.modo === 'insertar') {
      const nuevas = (Array.isArray(this.cambios) ? this.cambios : [this.cambios]).map((v: Fila) => ({ id: uid(), created_at: new Date().toISOString(), ...v }));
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

/** En la demo se entra como dueño de La Fogata (cliente) o como administrador de NBC. */
export const DUENO_DEMO = 'd9000000-0000-4000-8000-000000000002';
export const NEGOCIO_DEMO = N1;

export function clienteDemo(rol: 'cliente' | 'admin' = 'cliente'): any {
  const id = rol === 'admin' ? YO : DUENO_DEMO;
  const usuario = { id, email: USUARIOS[id] };
  return {
    from: (tabla: string) => new Consulta(tabla),
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }) }) },
    auth: {
      getUser: async () => ({ data: { user: usuario }, error: null }),
      signOut: async () => ({ error: null }),
      exchangeCodeForSession: async () => ({ data: {}, error: null }),
      signInWithOtp: async () => ({ data: {}, error: null }),
      admin: {
        getUserById: async (id: string) => ({ data: { user: { id, email: USUARIOS[id] ?? 'equipo@demo.co' } }, error: null }),
        listUsers: async () => ({ data: { users: Object.entries(USUARIOS).map(([id, email]) => ({ id, email })) }, error: null }),
        inviteUserByEmail: async (email: string) => { const id = uid(); USUARIOS[id] = email; return { data: { user: { id, email } }, error: null }; },
      },
    },
  };
}
