// Términos de uso y Política de privacidad de TuChat (/terminos y /privacidad).
// Formato: "## " título, "- " lista, "1. " pasos, "| a | b |" tabla (la primera fila es el encabezado), **negrita** y [texto](enlace).
// Si cambia un texto, cambia también VIGENCIA. Cambios importantes: avisar antes a los clientes, como dicen los mismos textos.
const VIGENCIA = '22 de diciembre de 2026';
const TITULAR = 'Jorge Andrés Romero Díaz, con nombre comercial Ámbar Couture, cédula de ciudadanía y RUT 80.031.674';
const DIRECCION = 'Calle 15 # 42-21, Casa 7, Bugambiles, barrio El Buque, Villavicencio, Meta';
const CORREO = '[jorge@tuchat.app](mailto:jorge@tuchat.app)';
const TELEFONO = '[+57 313 581 3769](tel:+573135813769)';

export type TextoLegal = { titulo: string; vigencia: string; texto: string };

export const TERMINOS: TextoLegal = { titulo: 'Términos de uso', vigencia: `Vigentes desde el ${VIGENCIA}`, texto: `
## 1. Quiénes somos y qué aceptas

TuChat (www.tuchat.app) es un servicio de ${TITULAR} y domicilio en ${DIRECCION}, Colombia. En estos términos, “TuChat” o “nosotros” es esa persona, y “tú” o “el negocio” es quien contrata el servicio.

Al contratar TuChat o usar tu cuenta aceptas estos términos y la [Política de privacidad](/privacidad). Si lo haces por una empresa, declaras que puedes obligarla.

## 2. Qué hace TuChat

TuChat reúne los mensajes de tus canales, los responde con inteligencia artificial, organiza tus contactos en un CRM y ofrece módulos adicionales. Las funciones, los límites y el soporte que recibes son los de tu plan y tus módulos, publicados en www.tuchat.app o acordados contigo por escrito.

## 3. Tu cuenta

- Debes ser mayor de edad y dar información verdadera.
- Cuida tu contraseña y no la compartas. Respondes por lo que hagan los usuarios que autorices.
- Avísanos de inmediato si crees que alguien entró a tu cuenta sin permiso.

## 4. Conexión con otros servicios

TuChat funciona conectado a servicios de otras empresas, como Meta (WhatsApp, Instagram y Messenger), TikTok cuando esa conexión esté disponible, Google Calendar, Anthropic, pasarelas de pago y Siigo. Al conectarlos nos autorizas a usarlos en tu nombre para prestarte el servicio, y debes cumplir las condiciones de cada uno.

Esas empresas pueden cambiar sus reglas, limitar funciones o suspender cuentas. No controlamos sus decisiones ni sus fallas, pero te ayudaremos a buscar una solución. Puedes desconectar un servicio cuando quieras, y las funciones que dependen de él dejarán de operar.

## 5. Respuestas de la inteligencia artificial

- La inteligencia artificial responde con la información que tú cargas. Puede equivocarse o dar respuestas incompletas.
- Debes mantener al día tus precios, horarios y condiciones, probar el agente antes de activarlo y revisar sus conversaciones.
- Puedes pausarla en un chat, dejarla solo en sugerencias o apagarla.
- No reemplaza la asesoría de un profesional en temas médicos, legales, financieros o migratorios.
- No la presentes como una persona real ante quien pregunte si habla con una inteligencia artificial.

## 6. Uso permitido

No puedes usar TuChat para:

- Enviar mensajes masivos no solicitados o escribir a quien no lo autorizó o pidió no ser contactado.
- Engañar, suplantar a otros, acosar o discriminar.
- Ofrecer productos o servicios ilegales, o los que prohíban las plataformas que conectes.
- Tratar datos sensibles o de menores de edad sin cumplir los requisitos de la ley.
- Copiar o revender la plataforma sin permiso, vulnerar su seguridad o entrar a datos de otros negocios.

## 7. Datos de tus clientes

Los datos de tus clientes son tuyos. Ante la ley tú eres el responsable de su tratamiento y nosotros el encargado: los tratamos por tu cuenta, para prestarte el servicio y según tus instrucciones.

Tú te comprometes a:

- Tener tu propia política de tratamiento de datos y un canal para atender a tus clientes.
- Mantener correctos tu razón social, tu responsable de datos y tu aviso de privacidad en TuChat.
- Tener autorización para los contactos y conversaciones que cargues.

Nosotros nos comprometemos a:

- Usar esos datos solo para prestarte el servicio, protegerlos y guardar su confidencialidad.
- Avisarte si ocurre un incidente de seguridad que los afecte.
- Ayudarte a responder consultas y solicitudes de corrección o eliminación.
- Exigir protección adecuada a los proveedores que usamos, descritos en la Política de privacidad.

## 8. Precios y pagos

- Pagas una implementación una sola vez y una mensualidad según tu plan y tus módulos. En la página se indica si cada precio incluye IVA.
- Las conversaciones que superen el límite del plan se cobran aparte, al valor publicado para tu plan.
- Los cobros de Meta por mensajes y el consumo de inteligencia artificial en tu cuenta de Anthropic los pagas tú directamente a esas empresas.
- Cada factura vence a los 5 días de emitida. Si pasan más de 15 días desde el vencimiento sin pago, el servicio puede pausarse. Se reactiva cuando te pones al día.
- Te avisaremos los cambios de precio con al menos 30 días de anticipación.

## 9. Cancelación y retracto

Puedes cancelar cuando quieras escribiendo a ${CORREO}. El servicio sigue activo hasta el final del mes pagado y no se generan más mensualidades. La implementación no se devuelve cuando ya se hizo el trabajo, salvo que la ley disponga otra cosa.

Si la ley te reconoce el derecho de retracto, puedes ejercerlo dentro de los 5 días hábiles siguientes a la contratación, salvo que el servicio ya haya empezado con tu acuerdo.

Podemos suspender o terminar tu cuenta si incumples estos términos, si una plataforma o autoridad lo exige o si hay un riesgo de seguridad. Cuando sea posible, te avisaremos antes para que puedas corregirlo.

## 10. Qué pasa con tus datos al terminar

Durante los 30 días siguientes a la terminación puedes pedirnos una copia de los datos de tu negocio. Después los eliminaremos, salvo los que la ley nos obligue a conservar, como los de facturación.

## 11. Propiedad intelectual

La plataforma, su código, su marca y su diseño son de TuChat o de quienes nos dieron licencia. Te damos permiso para usarlos mientras tengas el servicio. Tu marca, tus catálogos y tus contenidos siguen siendo tuyos, y nos permites usarlos solo para prestarte el servicio.

## 12. Disponibilidad y soporte

Trabajamos para que TuChat esté disponible siempre, pero puede haber interrupciones por mantenimiento, fallas o causas de otros proveedores. El horario y los tiempos de soporte son los publicados para tu plan.

## 13. Responsabilidad

Respondemos por los daños directos que causemos por incumplir estos términos. No garantizamos un número de ventas ni respondemos por información equivocada que hayas cargado, por el mal uso de tu cuenta o por fallas de servicios de terceros.

Hasta donde la ley lo permita, nuestra responsabilidad total no superará lo que pagaste en los últimos 3 meses. Este límite no aplica al dolo, a la culpa grave ni a los derechos que la ley no permite limitar.

## 14. Cambios a estos términos

Podemos actualizar estos términos. Si el cambio es importante, te avisaremos por correo o en tu panel con al menos 15 días de anticipación. Si no estás de acuerdo, puedes cancelar antes de que empiece a regir.

## 15. Ley aplicable y contacto

Estos términos se rigen por las leyes de Colombia. Primero buscaremos resolver cualquier diferencia de forma directa. Si no es posible, la resolverán los jueces o autoridades competentes de Colombia, sin afectar los derechos que tengas como consumidor.

Contacto: ${CORREO} · ${TELEFONO} · ${DIRECCION}` };

export const PRIVACIDAD: TextoLegal = { titulo: 'Política de privacidad y tratamiento de datos personales', vigencia: `Vigente desde el ${VIGENCIA}, conforme a la Ley 1581 de 2012`, texto: `
## 1. Quién responde por tus datos

TuChat (www.tuchat.app) es un servicio de ${TITULAR}, domicilio en ${DIRECCION}, Colombia, correo ${CORREO} y teléfono ${TELEFONO}. Jorge Andrés Romero Díaz atiende las solicitudes sobre datos personales.

Nuestro papel depende de quién seas:

- **Si contratas o usas TuChat para tu negocio**, somos responsables de los datos de tu cuenta.
- **Si le escribes a un negocio que usa TuChat**, el responsable es ese negocio. Nosotros tratamos tus datos por encargo suyo.

## 2. Qué datos tratamos

| De quién | Datos |
| Negocios y sus usuarios | Nombre, correo, teléfono, datos de la empresa y de facturación, información cargada al panel, solicitudes de soporte, y los identificadores, nombres de usuario y credenciales de las cuentas conectadas |
| Personas que escriben a un negocio | Número de WhatsApp o identificador de Instagram, Messenger o TikTok, nombre de perfil, mensajes, notas de voz, archivos enviados, anuncio de origen y registro de la autorización |
| Según los módulos del negocio | Citas, compras, pagos pendientes, contratos y firma (con dirección IP y fecha), y datos de empleados como turnos, ubicación al marcar y nómina |
| Quienes visitan la página | Dirección IP, tipo de navegador y las cookies necesarias para iniciar sesión y proteger la cuenta |

Los datos llegan de ti, del negocio que usa TuChat o de las plataformas que ese negocio conecta. Los pagos se hacen en la pasarela elegida, y no guardamos los datos completos de tu tarjeta.

## 3. Para qué los usamos

- Recibir, mostrar y responder mensajes, también con inteligencia artificial.
- Organizar contactos, citas, ventas y pagos del negocio.
- Enviar recordatorios. Las promociones se envían solo a quien las autorizó aparte.
- Proponer al negocio nuevas preguntas frecuentes a partir de sus propias conversaciones.
- Crear cuentas, cobrar el servicio, dar soporte y medir resultados y consumo.
- Proteger la plataforma y cumplir obligaciones legales.

No vendemos datos personales ni los usamos para mostrar publicidad de otros. La información de un negocio no se comparte con otros negocios.

## 4. Inteligencia artificial

Las respuestas de un negocio que usa TuChat pueden ser generadas por inteligencia artificial. Para prepararlas, los mensajes de la conversación se envían a Anthropic. Las notas de voz se pasan a texto con Groq solo después de que la persona autoriza el tratamiento de sus datos.

Puedes pedir en cualquier momento que te atienda una persona. No usamos tus conversaciones para entrenar modelos generales de inteligencia artificial.

## 5. Autorización

La primera vez que escribes a un negocio, TuChat te muestra su aviso de privacidad y te pide autorización con un botón. Guardamos la fecha, la versión del aviso y tu respuesta como prueba.

Si no autorizas, la inteligencia artificial no te atiende y el chat pasa a una persona del negocio. Quedan guardados el mensaje que enviaste, tu identificador y tu respuesta. Puedes pedir que los eliminen.

No estás obligado a entregar datos sensibles, como los de salud, religión u origen étnico. Si el servicio del negocio los necesita, el negocio debe pedirte una autorización expresa.

## 6. Con quién compartimos datos

Compartimos solo lo necesario con proveedores que nos ayudan a prestar el servicio:

| Proveedor | Para qué |
| Supabase | Base de datos, archivos e inicio de sesión |
| Vercel | Alojamiento de la página y la plataforma |
| Meta | Mensajes de WhatsApp, Instagram y Messenger |
| TikTok, si el negocio lo conecta cuando esté disponible | Mensajes directos de TikTok |
| Anthropic | Respuestas con inteligencia artificial |
| Groq | Pasar notas de voz a texto |
| ElevenLabs, si el negocio usa respuestas con voz | Convertir respuestas en audio |
| Google, si el negocio lo conecta | Citas en Google Calendar |
| Wompi, Bold o Mercado Pago, según el negocio | Enlaces y confirmación de pagos |
| Siigo, si el negocio lo conecta | Facturación electrónica |

También podemos entregar datos a una autoridad cuando la ley lo exija. Nuestro equipo de soporte puede entrar a la información de un negocio para configurarla, resolver fallas o atender sus solicitudes.

La base de datos está en Estados Unidos, y otros proveedores también pueden tratar datos en ese país o en otros. Al autorizar el tratamiento, aceptas que tus datos se procesen allí para prestar el servicio, con las medidas de protección que exige la ley.

## 7. Datos de Meta y TikTok

Usamos los datos que recibimos de WhatsApp, Instagram y Messenger solo para que el negocio que conectó sus cuentas gestione sus mensajes, comentarios y plantillas. El negocio puede retirar el permiso desde la configuración de su cuenta de Meta.

La conexión con TikTok funcionará cuando TikTok la apruebe y el negocio autorice su cuenta Business. En ese caso trataremos el identificador y el nombre de usuario de la cuenta conectada, el identificador de la conversación, el nombre de quien escribe y los mensajes directos. Las claves de acceso se guardan cifradas.

Usaremos los datos de TikTok solo para que el negocio reciba y responda sus mensajes, también con inteligencia artificial como explica la sección 4. No los vendemos ni los usamos para publicidad. El negocio puede desconectar la cuenta desde su panel: al hacerlo, borramos las claves y le pedimos a TikTok retirar el permiso. También borramos los mensajes de TikTok ya recibidos y el nombre y el identificador de esos contactos. Las ventas, citas, pagos y pruebas de autorización se conservan sin esos datos.

## 8. Datos de Google

Si un negocio conecta Google Calendar, TuChat consulta sus horarios ocupados y crea o cambia las citas. No usamos esos datos para publicidad, no los vendemos y no los usamos para entrenar modelos generales de inteligencia artificial.

El uso y la transferencia de la información recibida de las API de Google cumplen la [Política de Datos del Usuario de los Servicios de API de Google](https://developers.google.com/terms/api-services-user-data-policy), incluidos los requisitos de uso limitado. El permiso se puede retirar en la cuenta de Google.

## 9. Cuánto tiempo los guardamos

Guardamos los datos mientras el negocio tenga el servicio o hasta que se pida su eliminación y esta proceda. Al terminar el servicio, el negocio tiene 30 días para pedir una copia y después los eliminamos. Conservamos por más tiempo solo lo que la ley exija, como la facturación y las pruebas de autorización.

Los proveedores pueden guardar registros temporales. Anthropic elimina normalmente los mensajes recibidos por su API en un máximo de 30 días, y Groq puede conservar registros hasta por 30 días, salvo excepciones de seguridad o de ley.

## 10. Cómo los protegemos

Usamos conexiones cifradas, permisos separados por negocio, acceso con usuario y claves guardadas de forma protegida. Ningún sistema es infalible. Si ocurre un incidente que afecte tus datos, avisaremos a los afectados y a la autoridad cuando corresponda.

## 11. Tus derechos

Puedes:

- Conocer, actualizar y corregir tus datos, y consultarlos gratis.
- Pedir prueba de tu autorización y saber qué uso les hemos dado.
- Retirar tu autorización o pedir que los eliminemos, salvo que exista un deber legal o contractual de conservarlos.
- Dejar de recibir promociones en cualquier momento.
- Presentar una queja ante la Superintendencia de Industria y Comercio, después de hacer el reclamo ante el negocio o ante nosotros.

## 12. Cómo pedir la corrección o eliminación de tus datos

1. Si le escribiste a un negocio, contacta al responsable de datos que aparece en su aviso de privacidad. También puedes escribirnos a ${CORREO} y le daremos traslado.
2. Si tienes una cuenta en TuChat, escribe a ${CORREO} con el asunto “Datos personales”.
3. Indica tu nombre, el número o usuario con el que escribiste, el negocio y lo que solicitas. Podemos pedirte que confirmes tu identidad.

Respondemos las consultas en máximo 10 días hábiles, ampliables 5 más, y los reclamos en máximo 15 días hábiles, ampliables 8 más. Si necesitamos la ampliación, te diremos el motivo.

## 13. Menores de edad

Las cuentas de TuChat son para mayores de edad. Si un negocio atiende a menores, debe contar con la autorización de su representante y respetar sus derechos. Si crees que tenemos datos de un menor sin permiso, escríbenos y los revisaremos.

## 14. Cambios a esta política

Publicaremos aquí cualquier cambio y su fecha. Si es importante, avisaremos antes de aplicarlo por correo o en el panel, y pediremos una nueva autorización cuando la ley lo exija.` };
