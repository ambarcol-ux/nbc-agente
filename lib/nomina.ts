// Personas: liquidación de nómina de referencia para Colombia. Valores 2027 por defecto, ajustables por variables de entorno.
// La nómina electrónica ante la DIAN se emite desde el software contable del negocio (por ejemplo, Siigo).
import { factorHora } from './asistencia.ts';
export const SMLMV = Number(process.env.NOMINA_SMLMV ?? 1927746);          // salario mínimo 2027
export const AUXILIO = Number(process.env.NOMINA_AUXILIO ?? 294254);        // auxilio de transporte 2027
export const HORAS_MES = Number(process.env.NOMINA_HORAS_MES ?? 180);       // jornada de 42 horas semanales (Ley 2101)

export type Empleado = { id: string; nombre: string; salario: number | string; tipo_contrato: string };
export type Novedad = { empleado_id: string; tipo: string; desde?: string | null; dias?: number | string | null; horas?: number | string | null; valor?: number | string | null };
/** Novedades en horas: extras y recargos (el factor sale de lib/asistencia.ts, con su fecha de vigencia). */
export const TIPOS_HORAS = ['hora_extra', 'hora_extra_nocturna', 'hora_extra_dominical', 'hora_extra_nocturna_dominical', 'recargo_nocturno', 'recargo_dominical'];
export type Linea = { empleado_id: string; nombre: string; dias: number; basico: number; auxilio: number; extras: number; incapacidad: number; vacaciones: number; bonificaciones: number; devengado: number; salud: number; pension: number; solidaridad: number; descuentos: number; deducciones: number; neto: number };

const r = (x: number) => Math.round(x);

/** Liquida un periodo de `diasPeriodo` días (15 para quincena, 30 para mes). Pura: se puede probar sola. */
export function liquidar(e: Empleado, novedades: Novedad[], diasPeriodo = 30): Linea {
  const salario = Number(e.salario), dia = salario / 30, hora = salario / HORAS_MES;
  const mias = novedades.filter((n) => n.empleado_id === e.id);
  const dias = (t: string) => mias.filter((n) => n.tipo === t).reduce((s, n) => s + Number(n.dias ?? 0), 0);
  const valor = (t: string) => mias.filter((n) => n.tipo === t).reduce((s, n) => s + Number(n.valor ?? 0), 0);
  const dInc = dias('incapacidad'), dVac = dias('vacaciones'), dLic = dias('licencia_remunerada'), dNo = dias('licencia_no_remunerada');
  const trabajados = Math.max(0, diasPeriodo - dInc - dVac - dNo);
  const contratista = e.tipo_contrato === 'prestacion', aprendiz = e.tipo_contrato === 'aprendizaje';
  void dLic; // las licencias remuneradas cuentan como días trabajados
  const basico = r(dia * trabajados);
  const hoyF = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const extras = contratista ? 0 : r(mias.filter((n) => TIPOS_HORAS.includes(n.tipo)).reduce((t, n) => t + Number(n.horas ?? 0) * hora * factorHora(n.tipo, n.desde ?? hoyF), 0));
  // Incapacidad: se reconoce el 66,67 % del día, sin bajar del mínimo diario
  const incapacidad = contratista ? 0 : r(dInc * Math.max(dia * 0.6667, SMLMV / 30));
  const vacaciones = contratista ? 0 : r(dVac * dia);
  const auxilio = contratista || salario > 2 * SMLMV ? 0 : r((AUXILIO / 30) * trabajados);
  const bonificaciones = r(valor('bonificacion'));
  const ibc = basico + extras + incapacidad + vacaciones;
  const salud = contratista || aprendiz ? 0 : r(ibc * 0.04);
  const pension = contratista || aprendiz ? 0 : r(ibc * 0.04);
  const solidaridad = contratista || aprendiz || salario < 4 * SMLMV ? 0 : r(ibc * 0.01);
  const descuentos = r(valor('descuento'));
  const devengado = basico + extras + incapacidad + vacaciones + auxilio + bonificaciones;
  const deducciones = salud + pension + solidaridad + descuentos;
  return { empleado_id: e.id, nombre: e.nombre, dias: trabajados, basico, auxilio, extras, incapacidad, vacaciones, bonificaciones, devengado, salud, pension, solidaridad, descuentos, deducciones, neto: devengado - deducciones };
}

/** Horas trabajadas según las marcas de asistencia. */
export const horasAsistencia = (a: { entrada: string; salida: string | null }[]) => a.reduce((s, x) => s + (x.salida ? (new Date(x.salida).getTime() - new Date(x.entrada).getTime()) / 36e5 : 0), 0);

export const CONTRATO_LABORAL = (d: { negocio: string; nit: string; nombre: string; documento: string; cargo: string; salario: string; inicio: string; fin: string | null; tipo: string }) =>
`CONTRATO INDIVIDUAL DE TRABAJO ${d.tipo === 'fijo' ? 'A TÉRMINO FIJO' : d.tipo === 'obra' ? 'POR OBRA O LABOR' : d.tipo === 'aprendizaje' ? 'DE APRENDIZAJE' : 'A TÉRMINO INDEFINIDO'}

Empleador: ${d.negocio}, NIT ${d.nit || '__________'}.
Trabajador(a): ${d.nombre}, documento ${d.documento || '__________'}.
Cargo: ${d.cargo || '__________'}.
Salario mensual: ${d.salario}, pagadero por quincenas vencidas.
Fecha de inicio: ${d.inicio}.${d.fin ? `\nFecha de terminación: ${d.fin}.` : ''}
Jornada: la máxima legal vigente, según el horario que fije el empleador.

1. Obligaciones. El trabajador cumplirá las funciones propias del cargo y las instrucciones del empleador, y guardará reserva sobre la información del negocio.
2. Periodo de prueba. Las partes pactan un periodo de prueba de dos meses${d.tipo === 'fijo' ? ', sin superar la quinta parte del término pactado' : ''}.
3. Seguridad social. El empleador afiliará al trabajador a salud, pensión, riesgos laborales y caja de compensación.
4. Datos personales. El trabajador autoriza el tratamiento de sus datos para la relación laboral, conforme a la Ley 1581 de 2012.

Este contrato se rige por el Código Sustantivo del Trabajo. Modelo de referencia: revíselo con su asesor laboral antes de firmar.`;
