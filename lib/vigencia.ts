// Vencimiento de la sesión: pasado este tiempo desde que la persona entró, hay que volver a entrar aunque la siga usando.
export const DIAS_SESION = 14;

type Datos = { sub?: string; amr?: { method: string; timestamp: number }[] };

/** Lee los datos del token de sesión. No revisa la firma: eso lo hace Supabase en cada consulta. */
export function datosToken(token: string | null | undefined): Datos | null {
  try { return JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString('utf8')) as Datos; } catch { return null; }
}

/** amr trae la hora en que la persona entró y no cambia cuando el token se renueva solo. */
export function sesionVencida(d: Datos | null, ahora = Date.now()) {
  const horas = (Array.isArray(d?.amr) ? d.amr : []).map((x) => Number(x?.timestamp)).filter(Number.isFinite);
  return horas.length > 0 && ahora - Math.max(...horas) * 1000 > DIAS_SESION * 864e5;
}
