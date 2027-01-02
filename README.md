# Plataforma de agente de ventas por WhatsApp (TuChat)

Una plataforma multicliente en marca blanca: un agente de IA en WhatsApp entrenado en neuroventas, con su CRM, su tablero y la implementación guiada. Encima de eso, cada negocio activa solo los módulos de gestión que necesita (inventario, agenda, contratos, caja, facturación, personas y más). El repo del ERP Ámbar no se toca: los módulos se escribieron de nuevo aquí, multiempresa desde el principio.

## Qué hace

| Pieza | Dónde |
|---|---|
| Página pública con los planes Responde y Crece, los módulos, los costos aparte, el autodiagnóstico, el soporte y el tablero | `app/page.tsx` |
| Panel del cliente: tablero, CRM y chats, lo que sabe el agente, formulario, WhatsApp, pruebas y soporte | `app/panel/[id]` |
| Panel de NBC: clientes, consumo y costo por cliente, instrucciones de neuroventas con versiones, plantillas por sector, soporte con tiempos y marca blanca | `app/admin` |
| Formulario de implementación de 10 pasos: ejemplos por sector, guarda solo el avance y avisa lo que falta | `lib/formulario.ts`, `components/Formulario.tsx` |
| Conexión oficial con un botón (Embedded Signup de Meta), con opción de seguir usando la app de WhatsApp Business (coexistencia) | `components/ConectarWhatsapp.tsx`, `app/api/whatsapp/conectar` |
| Plantillas de WhatsApp: crearlas con variables y ejemplos, enviarlas a revisión de Meta y ver su estado. La lista se lee de Meta, no se guarda | `app/panel/[id]/plantillas`, `lib/plantillas.ts`, `app/api/whatsapp/plantillas` |
| Webhook de WhatsApp: CRM, autorización Ley 1581 (tratamiento obligatoria y comercial opcional), notas de voz, respuesta del agente, alertas y paso a una persona | `app/api/whatsapp/webhook`, `lib/procesar.ts` |
| Agente: metodología de NBC + guion del sector + formulario + catálogo + preguntas aprobadas, en una sola llamada con salida estructurada | `lib/agente.ts` |
| Base de conocimiento: PDF, foto, CSV, enlace o texto. Lo convierte en preguntas para revisar | `app/api/conocimiento` |
| 20 preguntas de prueba antes de activar | `app/api/pruebas` |
| Lo que el agente no supo: el dueño lo contesta una vez y quedan resueltas las parecidas | `app/api/sin-respuesta` |
| Notas de voz: se pasan a texto con Groq (Whisper), solo cuando el cliente ya autorizó sus datos. Responder con voz es opcional, con ElevenLabs y los minutos de cada plan | `lib/voz.ts`, `lib/procesar.ts` |
| Indicadores por plan (4 y 8; los de pauta con ese módulo) | `lib/indicadores.ts` |
| Reporte cada 15 días por WhatsApp, monitoreo de agentes caídos y seguimiento a 24 h, 3 días y 7 días | `app/api/cron/*`, `vercel.json` |
| Medición de consumo: conversaciones, tokens, costo en USD y voz | tabla `consumo`, `lib/consumo-ia.ts` |
| Lectura de pauta de Meta, solo lectura (módulo Origen por anuncio y pauta) | `lib/pauta.ts` |
| Instagram y Messenger con el mismo agente (en los dos planes): un solo webhook para WhatsApp, `page` e `instagram` | `lib/canales.ts`, `lib/procesar.ts`, `components/ConectarRedes.tsx`, `app/api/meta/conectar` |
| TikTok con el mismo agente, apagado hasta que TikTok apruebe la app: botones, respuestas desde la app de TikTok que pausan la IA y claves cifradas que se renuevan solas | `lib/tiktok.ts`, `lib/tiktok-cuenta.ts`, `components/ConectarTiktok.tsx`, `app/api/tiktok` |
| Comentarios de Instagram: verlos por publicación, responder, ocultar, borrar y enviar un mensaje privado a quien comentó. Se leen de Meta al abrir la página, no se guardan | `app/panel/[id]/comentarios`, `lib/instagram.ts`, `app/api/instagram/comentarios` |
| Agenda de citas con Google Calendar o con la agenda interna: el agente ofrece solo horarios libres en botones y crea la cita | `lib/agenda.ts`, `app/api/google/*`, `app/panel/[id]/integraciones` |
| Enlace de pago dentro del chat (Wompi, Bold o Mercado Pago, con las llaves del negocio). Al confirmarse el pago queda la venta y se avisa | `lib/pagos.ts`, `lib/cobros.ts`, `app/api/pagos/[pasarela]` |
| Embudo de ventas por etapa y remarketing con plantillas aprobadas, solo a quien autorizó lo comercial | `app/panel/[id]/embudo`, `app/panel/[id]/campanas`, `lib/campanas.ts` |
| Equipo del negocio con el límite de usuarios de cada plan; cada chat tomado queda a cargo de esa persona | `app/panel/[id]/equipo` |
| Cobro de NBC a sus clientes: implementación, mensualidad y conversaciones extra con enlace de pago; pausa a los 15 días sin pagar y reactivación al pagar | `lib/facturacion.ts`, `app/api/cron/facturas`, `app/panel/[id]/pagos` |
| Finanzas de la alianza: reparto 60/40 y 50/50, fondo de pauta, cartera y referidos al ERP (20 % + 15 %) | `lib/finanzas.ts`, `app/admin/finanzas` |
| Soporte de primer nivel con IA (crea el ticket si hace falta una persona) y centro de ayuda con videos | `lib/soporte.ts`, `components/AsistenteSoporte.tsx`, `app/panel/[id]/ayuda`, `app/admin/ayuda` |

## Marca: TuChat o NBC

La marca se elige con la variable `NEXT_PUBLIC_MARCA` en Vercel: `tuchat` (por defecto) o `nbc`. Cambia nombre, logo, ícono, colores y los textos públicos; se define en `lib/marca.ts` y los archivos están en `public/marca`. Hay que volver a publicar después de cambiarla.

- Los datos de "Marca blanca" (tabla `agencias`) siguen mandando si alguien pone un nombre, logo o colores propios. Si conservan los de TuChat o NBC, manda la marca activa.
- La versión completa de antes del cambio está en la rama `version-nbc`.
- Nombres internos que no se tocaron porque los usan la base de datos, Vercel o las pasarelas: variables `NBC_*`, tabla `facturas_nbc` y avisos de pago con `?n=nbc`.
- La metodología de ventas es de NBC. En finanzas y en las instrucciones del agente (solo las ve el equipo) se sigue nombrando a NBC como socio.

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
| Punto de venta | Caja táctil por sede: categorías y búsqueda, cuadros grandes, descuento, pago en uno o varios medios con devuelta, recibo, turno de caja con base y cuadre, anulación con motivo. Descuenta el inventario de la sede y cada venta entra a Caja | `app/panel/[id]/pos`, `lib/pos.ts`, `lib/venta.ts`, `components/Terminal.tsx` |
| Alquiler | Alquiler por fecha del evento: calendario por artículo y día, qué está libre, contrato para firmar, abonos, depósito en garantía (no es ingreso), entrega con firma, devolución con retraso y daños, lavandería, arreglos y facturación. Usa Inventario; la base de datos impide apartar dos veces la misma unidad | `app/panel/[id]/alquiler`, `lib/alquiler.ts`, `lib/alquiler-servidor.ts` |
| Catálogos | Varios catálogos públicos por categoría, colección, sede o tipo, cada uno con su enlace, con o sin precios y con disponibilidad para la fecha del cliente. La IA también los comparte | `app/panel/[id]/catalogos`, `app/c/[token]`, `lib/catalogos.ts` |
| Lotes y comisiones | Plano interactivo por proyecto (disponible, separado, vendido), separación y venta con plan de cuotas, promesa de compraventa para firmar, cartera y mora, avisos de cuota por WhatsApp con enlace de pago, reglas de comisión por vendedor o proyecto (según pagos, por hitos o al firmar), liquidación por corte, página pública con simulador y portal del vendedor | `app/panel/[id]/lotes`, `app/lotes/[id]`, `components/PortalLotes.tsx`, `lib/lotes.ts`, `lib/lotes-servidor.ts`, `app/api/cron/lotes` |
| Asistente del jefe (viene con Lotes) | Chat que contesta en sus palabras qué se ha vendido, quién no ha pagado, qué lotes quedan, cuánto entró y cuánto se les debe a los vendedores. Solo consulta: los cálculos los hace el código y los datos salen con los permisos de quien pregunta. Usa el modelo de `AGENTE_MODELO` (se cambia con `ASISTENTE_MODELO`) y su costo queda en el consumo del negocio | `app/panel/[id]/asistente`, `lib/asistente-jefe.ts`, `lib/asistente-consultas.ts` |
| Asistencia y horas extra | QR por sede (`/marcar/[codigo]`) con documento, PIN y ubicación (radio de la sede), horarios semanales y turnos partidos o nocturnos, cambios puntuales, llegadas tarde, ausencias, jornadas por revisar y correcciones con motivo, horas extra detectadas con aprobación total o parcial, recargos nocturnos y dominicales con las fechas de la Ley 2466, reporte en CSV y paso a la nómina de Personas | `app/panel/[id]/asistencia`, `app/marcar/[codigo]`, `app/api/marcar`, `lib/asistencia.ts`, `lib/marcacion.ts`, `lib/festivos.ts` |
| Remarketing | Seguimiento a 24 h, 3 y 7 días y campañas por etapa | `app/panel/[id]/campanas`, `app/api/cron/seguimiento` |
| Recordatorios de pago | Lista de pagos pendientes y avisos por WhatsApp antes de vencer y ya vencidos (plantilla de Meta con 5 variables: nombre, valor, concepto, fecha y cómo pagar), con enlace de pago si está ese módulo. Respeta el horario de la Ley 2300 de 2023 | `app/panel/[id]/cobranza`, `lib/cobranza.ts`, `app/api/cron/cobranza` |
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
| Marketing con IA | Posts, historias, reels, correos y promociones con los datos del negocio. La IA la paga cada empresa en su cuenta de Anthropic | `app/panel/[id]/marketing`, `lib/marketing.ts` |
| Proveedores y compras | Órdenes de compra, recepción al inventario, pagos a caja, cuentas por pagar y portal del proveedor | `app/panel/[id]/proveedores`, `app/proveedor/[token]` |
| Aliados y referidos | Códigos que la IA reconoce en el chat, descuento, comisión y portal del aliado | `app/panel/[id]/aliados`, `lib/aliados.ts`, `app/aliado/[token]` |
| Producción a la medida | Órdenes de trabajo con etapas propias de cada negocio. Precio cotizado | `app/panel/[id]/produccion` |

Los módulos conversan entre sí cuando están los dos: un abono de contrato, una compra pagada o una nómina pagada entran a caja; una compra recibida suma al inventario; una venta con código de aliado deja su comisión.

Punto de venta y Asistencia también conversan con los demás: cada venta entra a Caja y descuenta el Inventario de la sede, y las extras aprobadas y los recargos de Asistencia pasan a la nómina de Personas. Sus tablas están en la migración `0006_pos_asistencia.sql`.

**Lotes y comisiones** no repite lo que ya existe: el lote es un producto del Inventario, el comprador un contacto del CRM, el vendedor un aliado, la promesa un contrato y los pagos son abonos. Por eso necesita Inventario, Contratos y Aliados activos (Caja y Enlace de pago son opcionales). Migración `0009_lotes.sql`. Lo pagado, la mora y la comisión ganada no se guardan: se calculan siempre desde los abonos. La tarea diaria libera las separaciones vencidas sin pago, envía los avisos y arma la liquidación de cada corte. Para los avisos hay que aprobar en Meta una plantilla con 5 variables: nombre, lote, valor, fecha y cómo pagar.

## Lo que se tomó del ERP Ámbar

- Las reglas del agente que funcionaron con clientes reales: primera respuesta corta y sin enlaces, no volver a saludar, disculpa si hubo demora, máximo 4 frases y un emoji, no decir que es una IA salvo que se lo pregunten, y la definición de cliente frío, tibio y caliente (`lib/whatsapp-ai.ts` del ERP).
- La respuesta en una sola llamada con salida estructurada (respuesta, temperatura, atender persona, falta información), con caché de 1 hora y esfuerzo bajo, en Claude Haiku 5.5.
- El cálculo de costo por llamada (`lib/ai-usage.ts`).
- La alerta cuando la cuenta de Claude se queda sin crédito (`lib/ai-credit-alert.ts`).
- Resolver juntas las preguntas pendientes que piden lo mismo (`lib/ia-faltantes.ts`).
- La autorización de datos separada: tratamiento obligatorio y comercial opcional, sin preseleccionar, con baja en cualquier momento (`lib/data-authorization.ts`).
- De los módulos se tomó la idea de qué hace cada uno (la lista de la propuesta). El código es nuevo: el ERP es de una sola empresa y su acta de entrega cede el código a Ámbar Couture, así que aquí no se copió nada de él.

## Supuestos para revisar con NBC

- Plan "Solo módulos" (`modulos`, migración `0015_plan_solo_modulos.sql`): base en $0 para quien no quiere mensajes ni IA. Trae 4 usuarios y una sede, y soporte como Responde. No sale en la página pública y no admite los módulos que dependen de los chats, WhatsApp o la IA (Remarketing, Recordatorios de pago, Pauta, Enlace de pago, Alertas y Marketing con IA). La mensualidad empieza cuando el equipo enciende el servicio en `/admin`. Como en los otros planes, la mora o la pausa no bloquean la entrada a los módulos.
- Recordatorios de pago todavía no tiene precio de catálogo, así que no sale en la página pública (`aMedida`). Se activa en `/admin/modulos`; sin valor, no se cobra. Costo técnico supuesto: $11.000.
- Alquiler y Catálogos no tienen precio aprobado: son `aMedida`, no salen en la página pública y el valor se escribe al activarlos en `/admin/modulos`. Costos técnicos supuestos: $20.000 y $11.000. Los dos necesitan Inventario.
- Alquiler: el contrato base y sus cláusulas (retraso, daños, garantía) los debe revisar el abogado de cada negocio. El IVA del alquiler lo define el contador: la factura queda en borrador sin IVA para revisarla.
- MATIAS API está armado con su documentación pública y no se ha probado contra su ambiente de pruebas ni contra la DIAN. Antes de facturar de verdad: contratar el paquete, que el contador valide la modalidad de "software propio", cargar cada negocio en `/panel/[id]/facturacion` (solo lo ve el administrador) y enviar facturas y notas crédito en modo de pruebas. Los recibos, anticipos y documentos soporte siguen solo por Siigo.
- Lotes y comisiones es un desarrollo a la medida (`aMedida` en `lib/modulos.ts`): no sale en la página pública ni en el catálogo de otros negocios. Se activa en `/admin/modulos`, donde se escribe el valor acordado; sin valor, no se cobra. Costo técnico supuesto: $20.000 (`COSTO_MODULO`).
- Lotes: la promesa base la debe revisar el abogado de cada negocio (linderos, fecha y notaría de la escritura, incumplimiento). El interés de las cuotas y la retención a las comisiones los define el negocio con su contador; por defecto van en 0.
- Lotes: si una venta se anula, el vendedor conserva lo ya liquidado y no gana nada más. La devolución al cliente se registra a mano en Caja.
- Punto de venta ($75.000/mes + $190.000 de implementación) y Asistencia y horas extra ($50.000/mes + $190.000): precios propuestos dentro del rango de $50.000 a $75.000 por módulo; falta que Andrés los confirme.
- Asistencia: la idea de estos dos módulos viene del repositorio Nexora (github.com/Shadow7099/nexora-), que no tiene licencia. Sin licencia no se puede copiar su código, así que se escribieron desde cero con la misma funcionalidad. Lo que no se trajo: passkeys (huella o Face ID) y aprobación de celulares nuevos; aquí un celular distinto deja la marcación por revisar. El PIN se guarda como texto, igual que en Personas: conviene pasarlo a hash antes de salir.
- Recargos y extras con fecha de vigencia (`lib/asistencia.ts`): nocturna desde las 7 p. m. desde el 25/12/2025, dominical 80 % / 90 % (1/7/2026) / 100 % (1/7/2027), jornada máxima 42 h desde el 15/7/2026. Conviene que el contador del negocio los revise.
- El fondo de pauta (10 % por defecto, se cambia en la tabla `agencias`) sale de la mensualidad después de los costos y antes del 50/50.
- Implementación de los dos planes: 60/40. Mensualidad del plan: costos primero, fondo de pauta y 50/50.
- Reparto de los módulos: por ahora cada módulo sigue la misma regla de la mensualidad (su costo técnico primero y luego 50/50). Falta acordarlo con NBC (`repartoModulo` en `lib/finanzas.ts`).
- Límites de los planes nuevos: Responde 500 conversaciones, 60 minutos de voz y 2 usuarios; Crece 1.000 conversaciones, 120 minutos y 5 usuarios.
- Clientes que estaban en Vende: la migración 0004 los pasa a Responde con Remarketing, Enlace de pago, Alertas y Agenda (lo que ya tenían). Los de Crece quedan en Crece con Remarketing, Enlace de pago, Alertas y Pauta. Conviene revisar el precio con cada uno.
- Facturación electrónica: los puntos de Siigo (`/auth`, `/v1/invoices`, `/v1/credit-notes`, `/v1/vouchers`, `/v1/purchases`) y los ids de documento, impuesto y forma de pago se deben probar en el ambiente de pruebas de Siigo con un negocio real antes de salir.
- La nómina es de referencia (salario mínimo 2027 $1.927.746, auxilio $294.254, jornada de 42 horas). No reemplaza la nómina electrónica ante la DIAN.
- El seguimiento automático y el remarketing van solo por WhatsApp: Instagram y Messenger no permiten escribir pasadas 24 horas.
- TikTok: el cliente escribe primero y hay 48 horas para responder (10 mensajes hasta que vuelva a escribir). No sirve con cuentas creadas en EE. UU. (piden otra revisión), el Espacio Económico Europeo, Suiza o el Reino Unido. Todavía no se guarda de qué anuncio de TikTok llegó el cliente (`im_referral_msg`).
- Bold: el aviso de pago se cruza por el id del enlace. Conviene probarlo en el modo de pruebas de Bold antes de salir.
- Para atender el soporte por WhatsApp con el mismo agente, se puede crear un "negocio" de NBC con su número de soporte y cargarle como conocimiento la guía del panel.

## Seguridad

La auditoría, lo corregido y lo pendiente están en [SEGURIDAD.md](SEGURIDAD.md). Aplica `supabase/migrations/0008_seguridad.sql` después de las demás.

## Puesta en marcha

1. Crear un proyecto en Supabase y correr `supabase/migrations/*.sql` en orden (la 0004 trae los módulos y las sedes).
2. Volver administrador de NBC al usuario del equipo. El comando está comentado al final de `0002_datos_iniciales.sql`.
3. Crear la app de Meta como proveedor de tecnología, con la configuración de Embedded Signup y el webhook en `https://DOMINIO/api/whatsapp/webhook`, suscrito a `messages`. Para Instagram y Messenger, el mismo webhook suscrito a los objetos `page` e `instagram` (messages, messaging_postbacks, messaging_referrals), con los permisos de `components/ConectarRedes.tsx`. Los comentarios no usan webhook. Crear las plantillas de alerta, reporte y seguimiento.
   - TikTok (opcional): correr `0012_tiktok.sql`, registrar `https://DOMINIO/api/tiktok/callback/` como *TikTok account holder redirect URL* y, cuando aprueben la Business Messaging API, poner `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET` en Vercel. El webhook se registra solo al conectar la primera cuenta.
   - Alquiler, catálogos y MATIAS: correr `0014_alquiler_catalogos_facturacion.sql` antes de publicar el código. Para facturar con MATIAS, poner en Vercel `MATIAS_URL` (dirección de producción que ellos entregan) y `MATIAS_TOKEN` (token general; cada negocio puede tener el suyo).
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
- **Clave de Anthropic de cada empresa**: es obligatoria para que la IA conteste y no hay clave compartida. Se prueba antes de guardar, queda cifrada con `IA_CLAVES_SECRETO` y solo se muestran los últimos 4 caracteres. Sin clave la IA no contesta (el CRM sí funciona). Si falta la clave, Anthropic la rechaza o la cuenta se queda sin saldo, avisa al dueño (máximo cada 6 horas).
- **Enseñarle a la IA**: chat donde el dueño le cuenta datos nuevos; lo nuevo queda en el conocimiento.
- **Aprende sola cada día** (`/api/cron/aprender`, 8:00 UTC): lee los chats que atendió el equipo y propone preguntas frecuentes para aprobar.

**Columnas secretas de `negocios`**: los usuarios del panel no pueden leer tokens ni claves (se concede columna por columna). Toda migración que agregue columnas a `negocios` debe terminar con `select public.nbc_permisos_negocios();`.
