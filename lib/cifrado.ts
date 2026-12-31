// Cifrado de claves de clientes (AES-256-GCM). La llave maestra vive solo en el servidor: IA_CLAVES_SECRETO.
import crypto from 'node:crypto';

function llave() {
  const s = process.env.IA_CLAVES_SECRETO || process.env.SUPABASE_SERVICE_ROLE_KEY || (process.env.NEXT_PUBLIC_SUPABASE_URL ? '' : 'solo-demo');
  if (!s) throw new Error('Falta IA_CLAVES_SECRETO');
  return crypto.createHash('sha256').update(s).digest();
}

export function cifrar(texto: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', llave(), iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), datos.toString('base64')].join('.');
}

const FORMATO = /^v1\.[\w+/=]{16}\.[\w+/=]{24}\.[\w+/=]*$/;
export const estaCifrado = (t: string) => FORMATO.test(t);

/** Token o llave listo para usar. Acepta los que se guardaron sin cifrar antes (los cifra la tarea diaria). */
export const abrir = (t: string) => (estaCifrado(t) ? descifrar(t) : t);

export function descifrar(guardado: string) {
  const [v, iv, tag, datos] = guardado.split('.');
  if (v !== 'v1') throw new Error('Formato de clave desconocido');
  const d = crypto.createDecipheriv('aes-256-gcm', llave(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
}
