// Plantillas de WhatsApp: reglas de Meta que se revisan antes de enviarlas. Sin red, para usarlas también en el navegador.
export const CATEGORIAS_PLANTILLA = { UTILITY: 'Utilidad', MARKETING: 'Marketing' } as const;
export type CategoriaPlantilla = keyof typeof CATEGORIAS_PLANTILLA;
// NBC envía sus mensajes en es_CO (enviarPlantilla): por eso va primero
export const IDIOMAS_PLANTILLA = { es_CO: 'Español (Colombia)', es: 'Español', en_US: 'Inglés (Estados Unidos)' } as const;
export type IdiomaPlantilla = keyof typeof IDIOMAS_PLANTILLA;

export type NuevaPlantilla = { nombre: string; categoria: CategoriaPlantilla; idioma: IdiomaPlantilla; texto: string; ejemplos: string[] };
export type PlantillaMeta = { id: string; name: string; language: string; status: string; category: string; components?: { type: string; text?: string }[] };

export const ESTADOS_PLANTILLA: Record<string, { nombre: string; punto: string }> = {
  APPROVED: { nombre: 'Aprobada', punto: 'bg-exito' },
  PENDING: { nombre: 'En revisión', punto: 'bg-tibio' },
  IN_APPEAL: { nombre: 'En apelación', punto: 'bg-tibio' },
  REJECTED: { nombre: 'Rechazada', punto: 'bg-caliente' },
  PAUSED: { nombre: 'Pausada por Meta', punto: 'bg-caliente' },
  DISABLED: { nombre: 'Desactivada por Meta', punto: 'bg-caliente' },
  LIMIT_EXCEEDED: { nombre: 'Límite alcanzado', punto: 'bg-caliente' },
  PENDING_DELETION: { nombre: 'Eliminándose', punto: 'bg-suave' },
  DELETED: { nombre: 'Eliminada', punto: 'bg-suave' },
  ARCHIVED: { nombre: 'Archivada', punto: 'bg-suave' },
};

/** Meta solo acepta minúsculas sin tildes, números y guion bajo. */
export const nombrePlantilla = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 512);

/** Números de las variables del texto, sin repetir y en orden. */
export const variablesDe = (texto: string) => [...new Set([...texto.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);

export const conEjemplos = (texto: string, ejemplos: string[]) => texto.replace(/\{\{(\d+)\}\}/g, (v, n) => ejemplos[Number(n) - 1]?.trim() || v);

/** Devuelve qué hay que corregir, o null si se puede enviar a Meta. */
export function errorPlantilla(p: NuevaPlantilla): string | null {
  const texto = p.texto.trim(), vars = variablesDe(texto);
  if (!/^[a-z0-9_]{1,512}$/.test(p.nombre) || !/[a-z0-9]/.test(p.nombre)) return 'Escribe un nombre con minúsculas, números y guion bajo.';
  if (!texto) return 'Escribe el texto del mensaje.';
  if (texto.length > 1024) return 'El texto puede tener hasta 1.024 caracteres.';
  if (/[{}]/.test(texto.replace(/\{\{\d+\}\}/g, ''))) return 'Hay una variable mal escrita. Deben verse así: {{1}}, {{2}}.';
  if (vars.some((v, i) => v !== i + 1)) return 'Numera las variables seguidas, empezando en {{1}}.';
  if (/^\{\{\d+\}\}|\{\{\d+\}\}$/.test(texto)) return 'El texto no puede empezar ni terminar con una variable.';
  if (vars.some((_, i) => !p.ejemplos[i]?.trim())) return 'Escribe un ejemplo para cada variable. Meta lo pide para revisar la plantilla.';
  return null;
}

/** Cuerpo que espera Meta en POST /{waba}/message_templates. */
export function cuerpoPlantilla(p: NuevaPlantilla) {
  const n = variablesDe(p.texto).length;
  return {
    name: p.nombre, category: p.categoria, language: p.idioma, parameter_format: 'POSITIONAL',
    components: [{ type: 'BODY', text: p.texto.trim(), ...(n ? { example: { body_text: [p.ejemplos.slice(0, n).map((e) => e.trim())] } } : {}) }],
  };
}

/** Error de Meta en palabras del cliente. */
export function errorDeMeta(e: unknown) {
  const m = (e as { meta?: { code?: number; error_subcode?: number; error_user_msg?: string; message?: string } })?.meta;
  if (m?.code === 190) return 'La conexión con WhatsApp venció. Vuelve a conectar el número en la sección WhatsApp.';
  if (m?.code === 200 || m?.code === 10) return 'La conexión no tiene permiso para administrar plantillas. Vuelve a conectar el número en la sección WhatsApp.';
  if (m?.code === 80008) return 'Meta recibió muchas solicitudes. Espera unos minutos e intenta de nuevo.';
  if (m?.error_subcode === 2388024) return 'Ya existe una plantilla con ese nombre en ese idioma. Usa otro nombre.';
  if (m) return `Meta respondió: ${m.error_user_msg || m.message || 'error sin detalle'}`;
  return 'No se pudo hablar con Meta. Intenta de nuevo.';
}

// Textos listos con las variables que NBC ya llena sola
export const PLANTILLAS_LISTAS: (Omit<NuevaPlantilla, 'idioma'> & { titulo: string })[] = [
  { titulo: 'Recordatorio de pago', nombre: 'recordatorio_pago', categoria: 'UTILITY', texto: 'Hola {{1}}, te recordamos tu pago de {{2}} por {{3}}, con fecha {{4}}. Puedes pagar así: {{5}}. Gracias.', ejemplos: ['Laura', '$150.000', 'Mensualidad de enero', '15 de enero', 'Transferencia a la cuenta de ahorros'] },
  { titulo: 'Recordatorio de cita', nombre: 'recordatorio_cita', categoria: 'UTILITY', texto: 'Hola {{1}}, te recordamos tu cita: {{2}}. Cuando llegues, confirma aquí: {{3}} y te atendemos.', ejemplos: ['Laura', 'viernes 15 de enero, 3:00 p. m.', 'https://nbc-agente.vercel.app/llegada/ejemplo'] },
];
