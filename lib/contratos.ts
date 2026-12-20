// Contratos y firma: plantillas con variables, cláusulas editables, abonos e historial.
import type { SupabaseClient } from '@supabase/supabase-js';

export type Clausula = { titulo: string; texto: string };
export const VARIABLES = ['negocio', 'cliente', 'documento', 'telefono', 'correo', 'detalle', 'valor', 'fecha', 'numero'] as const;

/** Reemplaza {{variable}} en el texto. Las que no vienen quedan en blanco con una línea para llenar a mano. */
export function llenar(texto: string, vars: Partial<Record<(typeof VARIABLES)[number], string>>) {
  return texto.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => (vars as Record<string, string | undefined>)[k]?.trim() || '__________');
}

export const saldo = (valor: number, abonos: { valor: number | string }[]) => Math.max(0, Number(valor) - abonos.reduce((s, a) => s + Number(a.valor), 0));

export const PLANTILLA_BASE = `CONTRATO N.º {{numero}}

Entre {{negocio}} y {{cliente}}, identificado(a) con documento {{documento}}, celular {{telefono}}, se acuerda lo siguiente el {{fecha}}:

Objeto: {{detalle}}.
Valor total: {{valor}}, que el cliente paga con los abonos registrados en este contrato.`;

export const CLAUSULAS_BASE: Clausula[] = [
  { titulo: 'Pagos y abonos', texto: 'El cliente puede pagar en abonos. El saldo debe estar pago antes de la entrega.' },
  { titulo: 'Cambios y cancelaciones', texto: 'Si el cliente cancela, los abonos se conservan como saldo a favor por 90 días.' },
  { titulo: 'Datos personales', texto: 'El cliente autoriza el tratamiento de sus datos para cumplir este contrato, conforme a la Ley 1581 de 2012.' },
];

export async function historial(sb: SupabaseClient, negocioId: string, contratoId: string, evento: string, detalle?: string) {
  await sb.from('historial_contrato').insert({ negocio_id: negocioId, contrato_id: contratoId, evento, detalle: detalle ?? null });
}
