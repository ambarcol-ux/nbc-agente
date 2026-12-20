# Plataforma de agente de ventas por WhatsApp (marca NBC)

Una plataforma multicliente en marca blanca: un agente de IA en WhatsApp entrenado en neuroventas, con su CRM, su tablero y la implementación guiada. Encima de eso, cada negocio activa solo los módulos de gestión que necesita (inventario, agenda, contratos, caja, facturación, personas y más). El repo del ERP Ámbar no se toca: los módulos se escribieron de nuevo aquí, multiempresa desde el principio.

## Qué hace

| Pieza | Dónde |
|---|---|
| Página pública con los planes Responde y Crece, los módulos, los costos aparte, el autodiagnóstico, el soporte y el tablero | `app/page.tsx` |
| Panel del cliente: tablero, CRM y chats, lo que sabe el agente, formulario, WhatsApp, pruebas y soporte | `app/panel/[id]` |
| Panel de NBC: clientes, consumo y costo por cliente, instrucciones de neuroventas con versiones, plantillas por sector, soporte con tiempos y marca blanca | `app/admin` |
| Formulario de implementación de 10 pasos: ejemplos por sector, guarda solo el avance y avisa lo que falta | `lib/formulario.ts`, `components/Formulario.tsx` |
| Conexión oficial con un botón (Embedded Signup de Meta), con opción de seguir usando la app de WhatsApp Business (coexistencia) | `components/ConectarWhatsapp.tsx`, `app/api/whatsapp/conectar` |
| Webhook de WhatsApp: CRM, autorización Ley 1581 (tratamiento obligatoria y comercial opcional), notas de voz, respuesta del agente, alertas y paso a una persona | `app/api/whatsapp/webhook`, `lib/procesar.ts` |
| Agente: metodología de NBC + guion del sector + formulario + catálogo + preguntas aprobadas, en una sola llamada con salida estructurada | `lib/agente.ts` |
| Base de conocimiento: PDF, foto, CSV, enlace o texto. Lo convierte en preguntas para revisar | `app/api/conocimiento` |
| 20 preguntas de prueba antes de activar | `app/api/pruebas` |
| Lo que el agente no supo: el dueño lo contesta una vez y quedan resueltas las parecidas | `app/api/sin-respuesta` |
| Notas de voz con ElevenLabs (voz a texto y texto a voz), con los minutos de cada plan | `lib/voz.ts` |
| Indicadores por plan (4 y 8; los de pauta con ese módulo) | `lib/indicadores.ts` |
| Reporte cada 15 días por WhatsApp, monitoreo de agentes caídos y seguimiento a 24 h, 3 días y 7 días | `app/api/cron/*`, `vercel.json` |
| Medición de consumo: conversaciones, tokens, costo en USD y voz | tabla `consumo`, `lib/consumo-ia.ts` |
| Lectura de pauta de Meta, solo lectura (módulo Origen por anuncio y pauta) | `lib/pauta.ts` |
| Instagram y Messenger con el mismo agente (en los dos planes): un solo webhook para WhatsApp, `page` e `instagram` | `lib/canales.ts`, `lib/procesar.ts`, `components/ConectarRedes.tsx`, `app/api/meta/conectar` |
| Agenda de citas con Google Calendar o con la agenda interna: el agente ofrece solo horarios libres en botones y crea la cita | `lib/agenda.ts`, `app/api/google/*`, `app/panel/[id]/integraciones` |
| Enlace de pago dentro del chat (Wompi, Bold o Mercado Pago, con las llaves del negocio). Al confirmarse el pago queda la venta y se avisa | `lib/pagos.ts`, `lib/cobros.ts`, `app/api/pagos/[pasarela]` |
| Embudo de ventas por etapa y remarketing con plantillas aprobadas, solo a quien autorizó lo comercial | `app/panel/[id]/embudo`, `app/panel/[id]/campanas`, `lib/campanas.ts` |
| Equipo del negocio con el límite de usuarios de cada plan; cada chat tomado queda a cargo de esa persona | `app/panel/[id]/equipo` |
| Cobro de NBC a sus clientes: implementación, mensualidad y conversaciones extra con enlace de pago; pausa a los 15 días sin pagar y reactivación al pagar | `lib/facturacion.ts`, `app/api/cron/facturas`, `app/panel/[id]/pagos` |
| Finanzas de la alianza: reparto 60/40 y 50/50, fondo de pauta, cartera y referidos al ERP (20 % + 15 %) | `lib/finanzas.ts`, `app/admin/finanzas` |
| Soporte de primer nivel con IA (crea el ticket si hace falta una persona) y centro de ayuda con videos | `lib/soporte.ts`, `components/AsistenteSoporte.tsx`, `app/panel/[id]/ayuda`, `app/admin/ayuda` |

## Planes y módulos

Dos planes (antes de IVA): **Responde** ($490.000 de implementación + $150.000/mes: la IA en WhatsApp, Instagram y Messenger con el CRM) y **Crece** ($1.000.000 + $300.000/mes: Responde + Inventario + Agenda). Todo lo demás es un módulo aparte que NBC activa por negocio en `/admin/modulos` (o el cliente lo pide desde `/panel/[id]/modulos`). Precios en `lib/modulos.ts`; sede adicional $50.000/mes.

Cómo funciona por dentro:

- La tabla `negocio_modulos` guarda qué módulos tiene cada negocio (con precio especial si hace falta, como en Producción a la medida). `modulosDe(plan, filas)` junta los del plan con los activados.
- Cada tabla de un módulo tiene su política RLS: `puede_ver_negocio(negocio_id) and modulo_activo(negocio_id, 'modulo')`. Si el módulo se apaga, los datos quedan guardados pero nadie los ve hasta volver a activarlo.
- El menú del panel muestra solo lo que el negocio tiene, y cada página revisa el módulo con `guardia()` (`lib/guardia.ts`). Las acciones del servidor usan `conModulo()` (`lib/api.ts`).
- La mensualidad sale en una sola factura con el detalle: plan, cada módulo y las sedes adicionales. La implementación de cada módulo se cobra una vez, el mes en que se activa (`lib/facturacion.ts`).
- Todo es por negocio y por sede (`sedes`): inventario, caja, citas, personas, metas y contratos.

| Módulo | Qué hace | Dónde |
|---|---|---|
| Remarketing | Seguimiento a 24 h, 3 y 7 días y campañas por etapa | `app/panel/[id]/campanas`, `app/api/cron/seguimiento` |
| Origen por anuncio y pauta | De qué anuncio llegó cada cliente y lectura de Meta Ads | `app/panel/[id]/pauta`, `lib/pauta.ts` |
| Enlace de pago | Wompi, Bold o Mercado Pago dentro del chat | `lib/cobros.ts` |
| Alertas de cliente caliente | Aviso al vendedor por WhatsApp | `lib/procesar.ts` |
| Inventario y disponibilidad | Existencias por sede, reservas por fechas (alquiler), traslados, mantenimiento, catálogo público. La IA consulta lo disponible | `app/panel/[id]/inventario`, `lib/inventario.ts`, `app/catalogo/[id]` |
| Agenda y citas | Agenda interna o Google Calendar, servicios, primeras visitas, agendamiento en línea con Ley 1581, recordatorio y llegada con QR | `app/panel/[id]/agenda`, `app/agendar/[id]`, `app/llegada/[codigo]`, `app/api/cron/recordatorios` |
| Contratos y firma | Plantillas con variables y cláusulas, firma en el celular (con IP y fecha), PDF, abonos e historial | `app/panel/[id]/contratos`, `app/firmar/[token]`, `lib/contratos.ts` |
| Caja y finanzas | Caja del día y cierre por sede, bancos y conciliación, cuentas por cobrar por edades, estado de resultados | `app/panel/[id]/caja`, `lib/caja.ts` |
| Facturación electrónica | Factura, recibo, anticipo, nota crédito y documento soporte por Siigo, con las credenciales de cada negocio | `app/panel/[id]/facturacion`, `lib/siigo.ts` |
| Personas | Equipo, asistencia con PIN, novedades, nómina de referencia y contrato laboral imprimible | `app/panel/[id]/personas`, `lib/nomina.ts` |
| Tablero gerencial | Metas por sede, semáforo y embudo, se actualiza solo | `app/panel/[id]/gerencial`, `lib/gerencial.ts` |
| Marketing con IA | Posts, historias, reels, correos y promociones con los datos del negocio. La IA se cobra al costo + 30 % | `app/panel/[id]/marketing`, `lib/marketing.ts` |
| Proveedores y compras | Órdenes de compra, recepción al inventario, pagos a caja, cuentas por pagar y portal del proveedor | `app/panel/[id]/proveedores`, `app/proveedor/[token]` |
| Aliados y referidos | Códigos que la IA reconoce en el chat, descuento, comisión y portal del aliado | `app/panel/[id]/aliados`, `lib/aliados.ts`, `app/aliado/[token]` |
| Producción a la medida | Órdenes de trabajo con etapas propias de cada negocio. Precio cotizado | `app/panel/[id]/produccion` |

Los módulos conversan entre sí cuando están los dos: un abono de contrato, una compra pagada o una nómina pagada entran a caja; una compra recibida suma al inventario; una venta con código de aliado deja su comisión.

## Lo que se tomó del ERP Ámbar

- Las reglas del agente que funcionaron con clientes reales: primera respuesta corta y sin enlaces, no volver a saludar, disculpa si hubo demora, máximo 4 frases y un emoji, no decir que es una IA salvo que se lo pregunten, y la definición de cliente frío, tibio y caliente (`lib/whatsapp-ai.ts` del ERP).
- La respuesta en una sola llamada con salida estructurada (respuesta, temperatura, atender persona, falta información), con caché de 1 hora y esfuerzo bajo, en Claude Haiku 5.5.
- El cálculo de costo por llamada (`lib/ai-usage.ts`).
- La alerta cuando la cuenta de Claude se queda sin crédito (`lib/ai-credit-alert.ts`).
- Resolver juntas las preguntas pendientes que piden lo mismo (`lib/ia-faltantes.ts`).
- La autorización de datos separada: tratamiento obligatorio y comercial opcional, sin preseleccionar, con baja en cualquier momento (`lib/data-authorization.ts`).
- De los módulos se tomó la idea de qué hace cada uno (la lista de la propuesta). El código es nuevo: el ERP es de una sola empresa y su acta de entrega cede el código a Ámbar Couture, así que aquí no se copió nada de él.

## Supuestos para revisar con NBC

- El fondo de pauta (10 % por defecto, se cambia en la tabla `agencias`) sale de la mensualidad después de los costos y antes del 50/50.
- Implementación de los dos planes: 60/40. Mensualidad del plan: costos primero, fondo de pauta y 50/50.
- Reparto de los módulos: por ahora cada módulo sigue la misma regla de la mensualidad (su costo técnico primero y luego 50/50). Falta acordarlo con NBC (`repartoModulo` en `lib/finanzas.ts`).
- Límites de los planes nuevos: Responde 500 conversaciones, 60 minutos de voz y 2 usuarios; Crece 1.000 conversaciones, 120 minutos y 5 usuarios.
- Clientes que estaban en Vende: la migración 0004 los pasa a Responde con Remarketing, Enlace de pago, Alertas y Agenda (lo que ya tenían). Los de Crece quedan en Crece con Remarketing, Enlace de pago, Alertas y Pauta. Conviene revisar el precio con cada uno.
- Facturación electrónica: los puntos de Siigo (`/auth`, `/v1/invoices`, `/v1/credit-notes`, `/v1/vouchers`, `/v1/purchases`) y los ids de documento, impuesto y forma de pago se deben probar en el ambiente de pruebas de Siigo con un negocio real antes de salir.
- La nómina es de referencia (salario mínimo 2027 $1.927.746, auxilio $294.254, jornada de 42 horas). No reemplaza la nómina electrónica ante la DIAN.
- El seguimiento automático y el remarketing van solo por WhatsApp: Instagram y Messenger no permiten escribir pasadas 24 horas.
- Bold: el aviso de pago se cruza por el id del enlace. Conviene probarlo en el modo de pruebas de Bold antes de salir.
- Para atender el soporte por WhatsApp con el mismo agente, se puede crear un "negocio" de NBC con su número de soporte y cargarle como conocimiento la guía del panel.

## Puesta en marcha

1. Crear un proyecto en Supabase y correr `supabase/migrations/*.sql` en orden (la 0004 trae los módulos y las sedes).
2. Volver administrador de NBC al usuario del equipo. El comando está comentado al final de `0002_datos_iniciales.sql`.
3. Crear la app de Meta como proveedor de tecnología, con la configuración de Embedded Signup y el webhook en `https://DOMINIO/api/whatsapp/webhook`, suscrito a `messages`. Para Instagram y Messenger, el mismo webhook suscrito a los objetos `page` e `instagram` (messages, messaging_postbacks, messaging_referrals), con los permisos pages_messaging e instagram_manage_messages. Crear las plantillas de alerta, reporte y seguimiento.
4. Crear el cliente OAuth de Google (Calendar API) con la dirección `https://DOMINIO/api/google/callback`.
5. Copiar `.env.example` a las variables de Vercel y publicar. Para Siigo hace falta el `SIIGO_PARTNER_ID` que da Siigo al registrarse como integrador; cada negocio pone su usuario y llave en su panel.
6. Para los recordatorios de citas: aprobar en Meta una plantilla con 3 variables (nombre, fecha y enlace de llegada) y poner su nombre en `negocios.plantilla_recordatorio`. La tarea corre cada hora.
7. Pruebas: `npm test`. Tipos: `npm run typecheck`.

Sin Supabase configurado la app arranca en modo demo, con La Fogata en Crece y casi todos los módulos activos para ver el sistema completo.

## Inteligencia artificial (control como en el ERP)

Panel del negocio → **Inteligencia artificial**:

- **Respuesta de la IA**: automática, solo sugerencias (la IA prepara y el equipo envía) o apagada.
- **Por chat**: "IA activa · Pausar" / "IA pausada · Reanudar". Si una persona escribe, la IA se pausa en ese chat; puede volver sola después de N horas sin que el equipo escriba.
- **Sugerencias**: en cada chat pausado la IA deja la respuesta propuesta; botones "Usar sugerencia" y "Sugerir con IA".
- **Modelo**: rápido (Haiku) o avanzado (Sonnet).
- **Reglas propias** del negocio, que se suman a la metodología de NBC.
- **Clave de Anthropic propia**: se prueba antes de guardar, queda cifrada con `IA_CLAVES_SECRETO` y solo se muestran los últimos 4 caracteres. Sin clave, usa la de NBC. Si la cuenta se queda sin saldo, avisa al dueño (máximo cada 6 horas).
- **Enseñarle a la IA**: chat donde el dueño le cuenta datos nuevos; lo nuevo queda en el conocimiento.
- **Aprende sola cada día** (`/api/cron/aprender`, 8:00 UTC): lee los chats que atendió el equipo y propone preguntas frecuentes para aprobar.

**Columnas secretas de `negocios`**: los usuarios del panel no pueden leer tokens ni claves (se concede columna por columna). Toda migración que agregue columnas a `negocios` debe terminar con `select public.nbc_permisos_negocios();`.
