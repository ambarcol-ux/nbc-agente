# Plataforma de agente de ventas por WhatsApp (marca NBC)

Una plataforma multicliente en marca blanca: un agente de IA en WhatsApp entrenado en neuroventas, con su CRM, su tablero y la implementación guiada. Está separada del ERP Ámbar y reutiliza lo que ya funciona allí.

## Qué hace

| Pieza | Dónde |
|---|---|
| Página pública con los planes Responde, Vende y Crece, los costos aparte, el autodiagnóstico, el soporte y el tablero | `app/page.tsx` |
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
| Indicadores por plan (4, 8 y 12) | `lib/indicadores.ts` |
| Reporte cada 15 días por WhatsApp, monitoreo de agentes caídos y seguimiento a 24 h, 3 días y 7 días | `app/api/cron/*`, `vercel.json` |
| Medición de consumo: conversaciones, tokens, costo en USD y voz | tabla `consumo`, `lib/consumo-ia.ts` |
| Lectura de pauta de Meta, solo lectura, para el plan Crece | `lib/pauta.ts` |
| Instagram y Messenger con el mismo agente (Vende y Crece): un solo webhook para WhatsApp, `page` e `instagram` | `lib/canales.ts`, `lib/procesar.ts`, `components/ConectarRedes.tsx`, `app/api/meta/conectar` |
| Agenda de citas con Google Calendar: el agente ofrece solo horarios libres en botones y crea el evento | `lib/agenda.ts`, `app/api/google/*`, `app/panel/[id]/integraciones` |
| Enlace de pago dentro del chat (Wompi, Bold o Mercado Pago, con las llaves del negocio). Al confirmarse el pago queda la venta y se avisa | `lib/pagos.ts`, `lib/cobros.ts`, `app/api/pagos/[pasarela]` |
| Embudo de ventas por etapa y remarketing con plantillas aprobadas, solo a quien autorizó lo comercial | `app/panel/[id]/embudo`, `app/panel/[id]/campanas`, `lib/campanas.ts` |
| Equipo del negocio con el límite de usuarios de cada plan; cada chat tomado queda a cargo de esa persona | `app/panel/[id]/equipo` |
| Cobro de NBC a sus clientes: implementación, mensualidad y conversaciones extra con enlace de pago; pausa a los 15 días sin pagar y reactivación al pagar | `lib/facturacion.ts`, `app/api/cron/facturas`, `app/panel/[id]/pagos` |
| Finanzas de la alianza: reparto 60/40 y 50/50, fondo de pauta, cartera y referidos al ERP (20 % + 15 %) | `lib/finanzas.ts`, `app/admin/finanzas` |
| Soporte de primer nivel con IA (crea el ticket si hace falta una persona) y centro de ayuda con videos | `lib/soporte.ts`, `components/AsistenteSoporte.tsx`, `app/panel/[id]/ayuda`, `app/admin/ayuda` |

## Lo que se tomó del ERP Ámbar

- Las reglas del agente que funcionaron con clientes reales: primera respuesta corta y sin enlaces, no volver a saludar, disculpa si hubo demora, máximo 4 frases y un emoji, no decir que es una IA salvo que se lo pregunten, y la definición de cliente frío, tibio y caliente (`lib/whatsapp-ai.ts` del ERP).
- La respuesta en una sola llamada con salida estructurada (respuesta, temperatura, atender persona, falta información), con caché de 1 hora y esfuerzo bajo, en Claude Haiku 5.5.
- El cálculo de costo por llamada (`lib/ai-usage.ts`).
- La alerta cuando la cuenta de Claude se queda sin crédito (`lib/ai-credit-alert.ts`).
- Resolver juntas las preguntas pendientes que piden lo mismo (`lib/ia-faltantes.ts`).
- La autorización de datos separada: tratamiento obligatorio y comercial opcional, sin preseleccionar, con baja en cualquier momento (`lib/data-authorization.ts`).

## Supuestos para revisar con NBC

- El fondo de pauta (10 % por defecto, se cambia en la tabla `agencias`) sale de la mensualidad después de los costos y antes del 50/50.
- En Crece, la reunión de arranque ($150.000) sale de la implementación para NBC y el resto va 60/40.
- El seguimiento automático y el remarketing van solo por WhatsApp: Instagram y Messenger no permiten escribir pasadas 24 horas.
- Bold: el aviso de pago se cruza por el id del enlace. Conviene probarlo en el modo de pruebas de Bold antes de salir.
- Para atender el soporte por WhatsApp con el mismo agente, se puede crear un "negocio" de NBC con su número de soporte y cargarle como conocimiento la guía del panel.

## Puesta en marcha

1. Crear un proyecto en Supabase y correr `supabase/migrations/*.sql` en orden.
2. Volver administrador de NBC al usuario del equipo. El comando está comentado al final de `0002_datos_iniciales.sql`.
3. Crear la app de Meta como proveedor de tecnología, con la configuración de Embedded Signup y el webhook en `https://DOMINIO/api/whatsapp/webhook`, suscrito a `messages`. Para Instagram y Messenger, el mismo webhook suscrito a los objetos `page` e `instagram` (messages, messaging_postbacks, messaging_referrals), con los permisos pages_messaging e instagram_manage_messages. Crear las plantillas de alerta, reporte y seguimiento.
4. Crear el cliente OAuth de Google (Calendar API) con la dirección `https://DOMINIO/api/google/callback`.
5. Copiar `.env.example` a las variables de Vercel y publicar.
6. Pruebas: `npm test`. Tipos: `npm run typecheck`.
