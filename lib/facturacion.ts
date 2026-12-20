// Cobro de NBC a sus negocios: implementación, mensualidad y conversaciones extra; pausa por cartera.
import { admin } from './supabase';
import { PLANES, IVA, conIva, pesos, type Plan } from './planes';
import { MODULOS, MARGEN_IA_MARKETING, implementacionModulo, mensualidad, esModulo } from './modulos';
import { crearEnlace, referencia, type Pasarela } from './pagos';
import { enviarPlantilla, enviarTexto } from './whatsapp';

type SB = ReturnType<typeof admin>;
export const DIAS_PARA_PAGAR = 5;
export const DIAS_CARTERA = 15; // a los 15 días sin pagar se pausa el servicio

const hoy = () => new Date(Date.now() - 5 * 3600e3); // fecha de Bogotá
const fecha = (d: Date) => d.toISOString().slice(0, 10);

export async function facturar(sb: SB, n: { id: string; nombre: string; plan: Plan; dueno_whatsapp: string | null }, concepto: 'implementacion' | 'mensualidad' | 'extras' | 'modulo', periodo: string, valor: number, detalle: string, clave = '', lineas?: unknown) {
  const { data: ya } = await sb.from('facturas_nbc').select('id').eq('negocio_id', n.id).eq('concepto', concepto).eq('periodo', periodo).eq('clave', clave).maybeSingle();
  if (ya || valor <= 0) return null;
  const ref = referencia('NBC');
  const total = conIva(valor);
  let url: string | null = null;
  const pasarela = process.env.NBC_PASARELA as Pasarela | undefined, llave = process.env.NBC_PASARELA_LLAVE;
  if (pasarela && llave) {
    try {
      url = await crearEnlace(pasarela, llave, { referencia: ref, valor: total, descripcion: `${detalle} · ${n.nombre}`,
        notificacion: pasarela === 'mercadopago' ? `${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/api/pagos/mercadopago?n=nbc` : undefined });
    } catch (e) { console.error('[factura enlace]', e); }
  }
  const vence = new Date(hoy().getTime() + DIAS_PARA_PAGAR * 864e5);
  const { data: f } = await sb.from('facturas_nbc').insert({ negocio_id: n.id, concepto, periodo, clave, detalle: lineas ?? null, valor, iva: total - valor, referencia: ref, url, vence: fecha(vence) }).select('id').single();
  await avisarDueno(n.dueno_whatsapp, `Hola, ${n.nombre}: tu ${detalle} por ${pesos(total)} (IVA incluido) está lista. Vence el ${fecha(vence)}.${url ? ` Paga aquí: ${url}` : ''}`, [n.nombre, detalle, pesos(total), url ?? '']);
  return f?.id ?? null;
}

/** Aviso al dueño desde el WhatsApp de NBC (plantilla aprobada, porque suele estar fuera de las 24 horas). */
async function avisarDueno(a: string | null, texto: string, variables: string[]) {
  const pid = process.env.NBC_WA_PHONE_ID, token = process.env.NBC_WA_TOKEN;
  if (!a || !pid || !token) return;
  const c = { phoneNumberId: pid, token };
  try {
    if (process.env.NBC_PLANTILLA_COBRO) await enviarPlantilla(c, a, process.env.NBC_PLANTILLA_COBRO, variables);
    else await enviarTexto(c, a, texto);
  } catch (e) { console.error('[aviso cobro]', e); }
}

/** Corre a diario: crea las facturas que falten y aplica la pausa por cartera. */
export async function cicloFacturacion(sb: SB) {
  const h = hoy();
  const periodo = fecha(new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth(), 1)));
  const anterior = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - 1, 1));
  const { data: negocios } = await sb.from('negocios').select('id, nombre, plan, estado, dueno_whatsapp, created_at').neq('estado', 'pausado');
  const r = { creadas: 0, pausados: 0, reactivados: 0 };
  for (const n of negocios ?? []) {
    const plan = n.plan as Plan;
    // Implementación: una sola vez, al crear el negocio
    if (await facturar(sb, n, 'implementacion', fecha(new Date(n.created_at)), PLANES[plan].implementacion, `implementación del plan ${PLANES[plan].nombre}`)) r.creadas++;
    const [{ data: mods }, { count: sedes }] = await Promise.all([
      sb.from('negocio_modulos').select('modulo, activo, desde, precio_mensual, precio_implementacion').eq('negocio_id', n.id),
      sb.from('sedes').select('id', { count: 'exact', head: true }).eq('negocio_id', n.id).eq('activa', true),
    ]);
    // Implementación de cada módulo que se agregó (los del plan no se cobran aparte)
    for (const mdl of mods ?? []) {
      const v = mdl.activo ? implementacionModulo(plan, mdl) : 0;
      if (v > 0 && esModulo(mdl.modulo) && await facturar(sb, n, 'modulo', String(mdl.desde), v, `implementación del módulo ${MODULOS[mdl.modulo].nombre}`, mdl.modulo)) r.creadas++;
    }
    // Mensualidad: desde que el agente está activo. Una sola factura: plan + módulos + sedes adicionales
    const men = mensualidad(plan, mods ?? [], sedes ?? 1);
    if (n.estado === 'activo' && await facturar(sb, n, 'mensualidad', periodo, men.total, `mensualidad (${men.lineas.map((l) => l.concepto).join(', ')})`, '', men.lineas)) r.creadas++;
    // Marketing con IA: el consumo de IA del mes anterior, al costo más 30 %
    const { data: piezas } = await sb.from('piezas_marketing').select('costo_usd').eq('negocio_id', n.id).gte('created_at', anterior.toISOString()).lt('created_at', new Date(periodo).toISOString());
    const usd = (piezas ?? []).reduce((s2, x) => s2 + Number(x.costo_usd), 0);
    const cop = Math.round(usd * Number(process.env.COSTO_TRM ?? 4000) * (1 + MARGEN_IA_MARKETING));
    if (cop > 0 && await facturar(sb, n, 'extras', fecha(anterior), cop, `consumo de IA de marketing de ${fecha(anterior).slice(0, 7)}`, 'marketing')) r.creadas++;
    // Conversaciones extra del mes anterior
    const { data: cons } = await sb.from('consumo').select('cantidad').eq('negocio_id', n.id).eq('tipo', 'conversacion')
      .gte('created_at', anterior.toISOString()).lt('created_at', new Date(periodo).toISOString());
    const extra = (cons ?? []).reduce((s, x) => s + Number(x.cantidad), 0) - PLANES[plan].conversaciones;
    if (extra > 0 && await facturar(sb, n, 'extras', fecha(anterior), extra * PLANES[plan].extraConversacion, `${extra} conversaciones extra de ${fecha(anterior).slice(0, 7)}`)) r.creadas++;
  }
  // Cartera
  await sb.from('facturas_nbc').update({ estado: 'vencida' }).eq('estado', 'pendiente').lt('vence', fecha(h));
  const limite = fecha(new Date(h.getTime() - DIAS_CARTERA * 864e5));
  const { data: morosas } = await sb.from('facturas_nbc').select('negocio_id').eq('estado', 'vencida').lt('vence', limite);
  const morosos = new Set((morosas ?? []).map((f) => f.negocio_id));
  for (const id of morosos) {
    const { data: n } = await sb.from('negocios').select('pausado_por_cartera, nombre').eq('id', id).single();
    if (n && !n.pausado_por_cartera) {
      await sb.from('negocios').update({ pausado_por_cartera: true }).eq('id', id);
      await sb.from('alertas').insert({ negocio_id: id, tipo: 'cartera', detalle: `${n.nombre}: servicio pausado por ${DIAS_CARTERA} días sin pago. Se reactiva solo al pagar.` });
      r.pausados++;
    }
  }
  const { data: pausados } = await sb.from('negocios').select('id').eq('pausado_por_cartera', true);
  for (const p of pausados ?? []) if (!morosos.has(p.id)) { await sb.from('negocios').update({ pausado_por_cartera: false }).eq('id', p.id); r.reactivados++; }
  return r;
}

export const ivaDe = (v: number) => Math.round(v * IVA);
