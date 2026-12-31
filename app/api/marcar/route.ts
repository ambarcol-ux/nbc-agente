import { cookies } from 'next/headers';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { json, modulosNegocio } from '@/lib/api';
import { AVISO_LIMITE, puedeUsar } from '@/lib/limites';
import { admin } from '@/lib/supabase';
import { marcar, verificarPin } from '@/lib/marcacion';

const Entrada = z.object({
  codigo: z.string().min(6).max(64),
  documento: z.string().trim().min(3).max(30),
  pin: z.string().trim().min(1).max(12),
  pos: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), precision: z.number().min(0).max(100000) }).nullable().optional(),
});

// Marcación pública desde el QR de la sede. El empleado se identifica con su documento y su PIN.
export async function POST(req: Request) {
  const d = Entrada.safeParse(await req.json().catch(() => null));
  if (!d.success) return json({ ok: false, motivo: 'Datos incompletos' }, 400);
  if (!(await puedeUsar(req.headers, null, 'marcar'))) return json({ ok: false, motivo: AVISO_LIMITE }, 429);
  const sb = admin();
  const { data: sede } = await sb.from('sedes').select('id, negocio_id, activa, negocio:negocios(plan, estado)').eq('codigo_marcacion', d.data.codigo).maybeSingle();
  const neg = sede?.negocio as unknown as { plan: string; estado: string } | null;
  if (!sede || !sede.activa || !neg) return json({ ok: false, motivo: 'Este código QR ya no sirve. Pide el nuevo a tu administrador' }, 404);
  if (!(await modulosNegocio(sb, sede.negocio_id, neg.plan)).has('asistencia')) return json({ ok: false, motivo: 'La asistencia no está activa en este negocio' }, 403);
  const doc = d.data.documento.replace(/\D/g, '') || d.data.documento;
  const { data: emps } = await sb.from('empleados').select('id, nombre, pin, documento, activo').eq('negocio_id', sede.negocio_id).eq('activo', true);
  const e = (emps ?? []).find((x) => String(x.documento ?? '').replace(/\D/g, '') === doc || x.documento === d.data.documento);
  // No se revela si el documento existe
  if (!e) return json({ ok: false, motivo: 'Documento o PIN incorrecto' }, 401);
  const errPin = await verificarPin(sb, sede.negocio_id, e, d.data.pin, sede.id);
  if (errPin) return json({ ok: false, motivo: errPin === 'PIN incorrecto' ? 'Documento o PIN incorrecto' : errPin }, 401);

  // Cookie del celular (httpOnly, 400 días); en la base solo queda su huella (hash)
  const jar = await cookies();
  let disp = jar.get('nbc_disp')?.value;
  if (!disp) { disp = randomBytes(24).toString('hex'); jar.set('nbc_disp', disp, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 400 * 86400, path: '/' }); }
  const r = await marcar(sb, { negocioId: sede.negocio_id, empleadoId: e.id, sedeId: sede.id, origen: 'qr', pos: d.data.pos ?? null, dispositivo: disp });
  return json({ ...r, nombre: e.nombre.split(' ')[0] }, r.ok ? 200 : 422);
}
