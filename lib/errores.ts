// Mensajes de error que sí puede leer el cliente. Lo demás (base de datos, respuestas crudas de Meta) solo va a los registros del servidor.

/** Error escrito para la persona: su mensaje se puede mostrar tal cual. */
export class ErrorVisible extends Error {
  constructor(mensaje: string) { super(mensaje); this.name = 'ErrorVisible'; }
}

/** Texto para la pantalla: el del error si es para la persona, lo que Meta escribió para el usuario, o el mensaje general. */
export function mensajeVisible(e: unknown, general: string) {
  if (e instanceof ErrorVisible) return e.message;
  const m = (e as { meta?: { code?: number; error_user_msg?: string } } | null)?.meta;
  if (m?.error_user_msg) return `Meta respondió: ${m.error_user_msg}`;
  return m?.code ? `${general} (código ${m.code} de Meta)` : general;
}
