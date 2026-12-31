# Seguridad de la plataforma NBC

Auditoría del 21/12/2026 sobre `main`, guiada por las skills de
[Anthropic-Cybersecurity-Skills](https://github.com/mukul975/Anthropic-Cybersecurity-Skills)
(IDOR y autorización por función, SSRF, webhooks y pagos, OAuth, cabeceras HTTP, Supabase/RLS,
secretos en el historial, dependencias, inyección CSV y abuso de formularios públicos).

## Lo que se corrigió

| # | Riesgo | Dónde | Corrección |
|---|--------|-------|------------|
| 1 | **Crítico.** Un negocio pone su propio secreto de Wompi (o su llave de Mercado Pago) y con él podía firmar un aviso falso que daba por pagada una factura de NBC (y lo sacaba de la pausa por cartera) o un cobro de otro negocio. | `app/api/pagos/[pasarela]`, `lib/cobros.ts` | El aviso firmado con llaves de un negocio solo paga cobros de ese negocio; las facturas de NBC solo se pagan con las llaves de NBC. |
| 2 | **Alto.** Un pago por menos del valor cobrado se daba por bueno. | `lib/cobros.ts` | Se exige que el valor pagado alcance el cobrado (o la factura con IVA). |
| 3 | **Alto.** SSRF: el enlace de la base de conocimiento podía apuntar a la red interna o a los metadatos del servidor. | `app/api/conocimiento`, `lib/red.ts` | Solo http(s) públicos: se revisa el DNS, se bloquean IPs privadas, locales y de metadatos, cada redirección se revisa otra vez, con tope de tiempo (15 s) y de tamaño (5 MB). |
| 4 | **Medio.** Conexión forzada de Google Calendar (CSRF de OAuth): el `state` era solo el id del negocio. | `app/api/google/*` | `state` con un número de un solo uso que también va en una cookie httpOnly de 10 minutos. |
| 5 | **Medio.** Cualquiera con correo podía crearse una cuenta desde /entrar (el proyecto de Supabase es compartido con otras apps). | `app/entrar` | `shouldCreateUser: false`: solo entran los invitados por NBC o por el dueño. |
| 6 | **Medio.** El dueño de un negocio podía cambiar el estado de las solicitudes de soporte, y el cambio no filtraba por negocio. | `app/api/soporte` | Solo el equipo de NBC cambia el estado, con el negocio en el filtro y estados válidos. |
| 7 | **Medio.** Agenda pública: se podía usar un servicio o sede de otro negocio, y no había freno al abuso. | `app/agendar/[id]` | Sede y servicio deben ser del negocio; máximo 3 citas futuras por celular y 60 citas en línea por hora por negocio. |
| 8 | **Medio.** Sin cabeceras de seguridad. | `next.config.ts` | CSP (scripts propios y SDK de Meta), HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (solo ubicación para marcar), COOP, sin `X-Powered-By`, `noindex` en panel, admin, firma, llegada y API. |
| 9 | **Medio.** Funciones de permisos (security definer) se podían llamar sin iniciar sesión, y el rol anónimo tenía permisos de escritura sobre las tablas (RLS lo frenaba, pero era una sola barrera). | `supabase/migrations/0008_seguridad.sql` | Se quita `execute` al rol anónimo y todo permiso de `anon` sobre las tablas de NBC. Vuelve a aplicar el ocultamiento de tokens por columna. |
| 10 | **Bajo.** Inyección de fórmulas en el CSV de asistencia (nombres que empiezan por `=`, `+`, `-`, `@`). | `app/panel/[id]/asistencia/csv` | Se antepone `'` para que Excel lo trate como texto. |
| 11 | **Bajo.** Firma de Wompi comparada sin tiempo constante; avisos sin validar tamaño, JSON ni id. | `lib/pagos.ts`, `app/api/pagos` | Comparación en tiempo constante, tope de 100 KB, JSON y ids validados. |
| 13 | **Medio.** PIN de marcación en texto plano, visible en el formulario de Personas, y la marcación desde el panel sin límite de intentos. | `lib/pin.ts`, `lib/marcacion.ts`, `app/panel/[id]/personas` | El PIN se guarda con hash (scrypt con sal) y se compara en tiempo constante. Los PIN viejos se pasan a hash la primera vez que se usan bien. El formulario ya no lo muestra (vacío lo deja igual) y exige de 4 a 8 números. La marcación desde el panel usa el mismo bloqueo de 5 intentos. |
| 12 | **Bajo.** Respuestas del panel sin validar acción, texto ni valor. | `app/api/conversacion` | Validación de acción, largo del texto (4096) y valor. |

## Revisión de 18 puntos (31/12/2026)

| Punto | Qué pasaba | Corrección |
|---|---|---|
| Permisos (alto) | El rol `equipo` podía cambiar conexiones y llaves. | `permisoDueno` (`lib/api.ts`): WhatsApp, Instagram, Messenger, TikTok, Google, pagos, Siigo e IA solo los cambia el dueño o la agencia. |
| Sesiones | No vencían nunca. | Vencen 14 días después de entrar (`lib/vigencia.ts`), en `proxy.ts` y en cada permiso. |
| Siigo | La sesión se guardaba solo por usuario: con una llave falsa se usaba la de otra empresa. | La sesión se guarda por usuario y llave. |
| Tokens sin cifrar | Los de WhatsApp, Meta, Google y pagos se guardaban en claro. | Se guardan cifrados (`lib/cifrado.ts`, con `IA_CLAVES_SECRETO`) y se abren al llamar al servicio. La tarea diaria `facturas` cifra los anteriores. |
| Límite de uso | Las funciones de IA, marcar y agendar no tenían límite por persona o IP. | `lib/limites.ts` y migración `0016_limites_uso.sql`. Sin la migración no hay límite, pero todo funciona. |
| Validación | 8 rutas aceptaban cualquier cuerpo y daban error 500. | zod con `leer` (`lib/api.ts`); responden 400. |
| CSP | Permitía scripts en línea. | Nonce por visita en las páginas dinámicas (`proxy.ts`, `lib/csp.ts`). Portada, términos y privacidad son fijas y siguen con `'unsafe-inline'`. Una ruta nueva va en `RUTAS_NONCE` y en el matcher. |
| Errores | Mensajes técnicos en pantalla. | `mensajeVisible` (`lib/errores.ts`); el detalle queda en el registro. |

**No cambiar `IA_CLAVES_SECRETO`**: sin ella no se abren los tokens. Una vez cifrados, volver a una versión anterior del código deja sin conexión a los negocios.

## Lo que se revisó y está bien

- Todas las acciones del servidor y rutas del panel piden permiso del negocio (`permiso` / `conModulo`) y filtran por `negocio_id`.
- RLS activo en todas las tablas; `miembros` no se puede insertar ni editar desde el navegador.
- En la base (proyecto `politica`) los tokens y llaves de `negocios` ya están ocultos por columna (migración 0007).
- Webhook de WhatsApp/Meta con firma HMAC en tiempo constante; tareas programadas con `CRON_SECRET`.
- Tokens de firma, llegada y QR de marcación son aleatorios (UUID v4). El modo demo no se activa si hay Supabase.
- `npm audit`: 0 vulnerabilidades. Sin llaves ni secretos en el historial de git.

## Pendiente (no se tocó)

- Migración 0008 aplicada en Supabase el 21/12/2026. Falta aplicar la 0006.
- En Supabase Auth: desactivar "Allow new users to sign up" si las otras apps del proyecto no lo necesitan, y dejar solo las URL de redirección propias.
- Los avisos de pago de cada negocio en Wompi y Bold deben llevar `?n=<id del negocio>`; los de NBC, `?n=nbc` o nada.
