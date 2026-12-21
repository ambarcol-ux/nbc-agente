import { conModulo } from '@/lib/api';
import { fechaLocal, resumenPeriodo, type Extra, type Jornada } from '@/lib/asistencia';
import { horariosDe } from '@/lib/marcacion';

// Un texto que empieza por = + - @ se vuelve fórmula en Excel: se antepone ' para que quede como texto (inyección CSV)
const celda = (v: unknown) => { const t0 = String(v ?? ''); const t = typeof v === 'string' && /^[=+\-@\t\r]/.test(t0) ? `'${t0}` : t0; return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const n = (x: number) => x.toFixed(2).replace('.', ',');

// Reporte de asistencia en CSV (abre en Excel): resumen por persona y detalle de jornadas
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await conModulo(id, 'asistencia');
  if (!p) return new Response('Sin permiso', { status: 403 });
  const u = new URL(req.url), re = /^\d{4}-\d{2}-\d{2}$/;
  const hoy = fechaLocal(Date.now());
  const desde = re.test(u.searchParams.get('desde') ?? '') ? u.searchParams.get('desde')! : hoy, hasta = re.test(u.searchParams.get('hasta') ?? '') ? u.searchParams.get('hasta')! : hoy;
  const [{ data: emps }, { data: js }, { data: xs }, { horarios, excepciones }] = await Promise.all([
    p.sb.from('empleados').select('id, nombre, documento').eq('negocio_id', id).order('nombre'),
    p.sb.from('asistencias').select('empleado_id, entrada, salida, estado, trabajado_min, programado_min, tarde_min, recargo_nocturno_min, dominical_min, motivo_revision, motivo_correccion').eq('negocio_id', id).gte('entrada', new Date(Date.parse(`${desde}T00:00:00-05:00`)).toISOString()).lte('entrada', new Date(Date.parse(`${hasta}T23:59:59-05:00`)).toISOString()).order('entrada'),
    p.sb.from('horas_extra').select('empleado_id, detectadas_min, aprobadas_min, estado').eq('negocio_id', id).gte('fecha', desde).lte('fecha', hasta),
    horariosDe(p.sb, id),
  ]);
  const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) : '');
  const filas: unknown[][] = [[`Asistencia del ${desde} al ${hasta}`], [], ['Persona', 'Documento', 'Horas programadas', 'Horas trabajadas', 'Extra detectada', 'Extra aprobada', 'Recargo nocturno (h)', 'Dominical/festivo (h)', 'Llegadas tarde', 'Ausencias', 'Por revisar']];
  for (const e of emps ?? []) {
    const r = resumenPeriodo(e, (js ?? []) as Jornada[], (xs ?? []) as Extra[], horarios, excepciones, desde, hasta);
    filas.push([e.nombre, e.documento, n(r.programado_h), n(r.trabajado_h), n(r.extra_detectada_h), n(r.extra_aprobada_h), n(r.recargo_nocturno_h), n(r.dominical_h), r.tardes, r.ausencias, r.por_revisar]);
  }
  filas.push([], ['Jornadas'], ['Persona', 'Entrada', 'Salida', 'Trabajado (min)', 'Programado (min)', 'Tarde (min)', 'Estado', 'Observación']);
  const nom = (eid: string) => (emps ?? []).find((e) => e.id === eid)?.nombre ?? '';
  for (const j of js ?? []) filas.push([nom(j.empleado_id), hora(j.entrada), hora(j.salida), j.trabajado_min, j.programado_min, j.tarde_min, j.estado, j.motivo_correccion ?? j.motivo_revision]);
  const csv = '\uFEFF' + filas.map((f) => f.map(celda).join(';')).join('\n');
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="asistencia-${desde}-a-${hasta}.csv"` } });
}
