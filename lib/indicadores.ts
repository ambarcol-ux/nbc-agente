// Indicadores del tablero por plan.
import type { SupabaseClient } from '@supabase/supabase-js';
import { INDICADORES, incluyePlan, type Plan } from './planes';
import type { GastoAnuncio } from './pauta';

export type Resultado = Record<string, { nombre: string; valor: string; detalle?: unknown }>;

export async function calcular(sb: SupabaseClient, negocioId: string, plan: Plan, desde: Date, hasta: Date, pauta?: GastoAnuncio[]): Promise<Resultado> {
  const d = desde.toISOString(), h = hasta.toISOString();
  const [{ data: msgs }, { data: contactos }, { data: ventas }] = await Promise.all([
    sb.from('mensajes').select('contacto_id, direccion, autor, created_at').eq('negocio_id', negocioId).gte('created_at', d).lte('created_at', h).order('created_at').limit(20000),
    sb.from('contactos').select('id, temperatura, etapa, en_humano, notas, anuncio_id, anuncio_titulo, origen, created_at').eq('negocio_id', negocioId),
    sb.from('ventas').select('contacto_id, valor, por, recuperada, created_at').eq('negocio_id', negocioId).lte('created_at', h),
  ]);
  const m = msgs ?? [], c = contactos ?? [], vTodas = ventas ?? [];
  const v = vTodas.filter((x) => x.created_at >= d);
  const out: Resultado = {};
  const poner = (clave: string, valor: string, detalle?: unknown) => {
    const ind = INDICADORES.find((i) => i.clave === clave)!;
    if (incluyePlan(plan, ind.desde)) out[clave] = { nombre: ind.nombre, valor, detalle };
  };

  // Tiempo de primera respuesta (segundos promedio)
  const primero = new Map<string, { entra?: number; sale?: number }>();
  for (const x of m) {
    const p = primero.get(x.contacto_id) ?? {};
    const t = new Date(x.created_at).getTime();
    if (x.direccion === 'entrante' && p.entra === undefined) p.entra = t;
    if (x.direccion === 'saliente' && p.entra !== undefined && p.sale === undefined) p.sale = t;
    primero.set(x.contacto_id, p);
  }
  const tiempos = [...primero.values()].filter((p) => p.entra !== undefined && p.sale !== undefined).map((p) => (p.sale! - p.entra!) / 1000);
  poner('primera_respuesta', tiempos.length ? `${Math.round(tiempos.reduce((a, b) => a + b, 0) / tiempos.length)} s` : '—');

  // Conversaciones atendidas, por horario
  const activos = new Set(m.filter((x) => x.direccion === 'entrante').map((x) => x.contacto_id));
  const porHora = Array.from({ length: 24 }, () => new Set<string>());
  for (const x of m) if (x.direccion === 'entrante') porHora[new Date(x.created_at).getHours()].add(x.contacto_id);
  const noche = new Set(m.filter((x) => { const hh = new Date(x.created_at).getHours(); return x.direccion === 'entrante' && (hh >= 19 || hh < 7); }).map((x) => x.contacto_id));
  // Conversaciones por día (clientes distintos que escribieron ese día, hora de Colombia)
  const dia = (t: string | number | Date) => new Date(new Date(t).getTime() - 5 * 36e5).toISOString().slice(0, 10);
  const porDiaMap = new Map<string, Set<string>>();
  for (let t = desde.getTime(); t <= hasta.getTime(); t += 864e5) porDiaMap.set(dia(t), new Set());
  for (const x of m) if (x.direccion === 'entrante') porDiaMap.get(dia(x.created_at))?.add(x.contacto_id);
  const porDia = [...porDiaMap.entries()].map(([fecha, s]) => ({ fecha, n: s.size }));
  poner('conversaciones', String(activos.size), { porHora: porHora.map((s) => s.size), nocturnas: noche.size, porDia });

  const cs = c.filter((x) => activos.has(x.id));
  poner('temperatura', `${cs.filter((x) => x.temperatura === 'caliente').length} calientes`, {
    frio: cs.filter((x) => x.temperatura === 'frio').length, tibio: cs.filter((x) => x.temperatura === 'tibio').length, caliente: cs.filter((x) => x.temperatura === 'caliente').length,
  });
  const totalVentas = v.reduce((s, x) => s + Number(x.valor), 0);
  poner('ventas', String(v.length), { agente: v.filter((x) => x.por === 'agente').length, humano: v.filter((x) => x.por === 'humano').length, valor: totalVentas });
  poner('conversion', activos.size ? `${Math.round((new Set(v.map((x) => x.contacto_id)).size / activos.size) * 100)} %` : '—');

  const objeciones: Record<string, number> = {};
  for (const x of cs) for (const l of (x.notas ?? '').split('\n')) if (l.startsWith('Objeción:')) { const k = l.slice(9).trim().toLowerCase(); objeciones[k] = (objeciones[k] ?? 0) + 1; }
  const top = Object.entries(objeciones).sort((a, b) => b[1] - a[1]);
  poner('objeciones', top[0]?.[0] ?? '—', top.slice(0, 5));
  poner('recuperados', String(v.filter((x) => x.recuperada).length));
  const antes = new Set(vTodas.filter((x) => x.created_at < d).map((x) => x.contacto_id));
  poner('recompra', String(new Set(v.filter((x) => antes.has(x.contacto_id)).map((x) => x.contacto_id)).size));

  // Plan Crece: pauta
  if (pauta) {
    const gasto = pauta.reduce((s, x) => s + x.gasto, 0);
    const deAnuncio = c.filter((x) => x.anuncio_id && x.created_at >= d && x.created_at <= h);
    const ventasAnuncio = v.filter((x) => deAnuncio.some((k) => k.id === x.contacto_id));
    const valorAnuncio = ventasAnuncio.reduce((s, x) => s + Number(x.valor), 0);
    poner('costo_interesado', deAnuncio.length ? `$${Math.round(gasto / deAnuncio.length).toLocaleString('es-CO')}` : '—');
    poner('costo_venta', ventasAnuncio.length ? `$${Math.round(gasto / ventasAnuncio.length).toLocaleString('es-CO')}` : '—');
    poner('roas', gasto ? `${(valorAnuncio / gasto).toFixed(1)} x` : '—');
    const porAnuncio = pauta.map((a) => ({ ...a, ventas: ventasAnuncio.filter((x) => deAnuncio.find((k) => k.id === x.contacto_id)?.anuncio_id === a.anuncio_id).length }))
      .sort((a, b) => b.ventas - a.ventas);
    poner('mejor_anuncio', porAnuncio[0]?.ventas ? porAnuncio[0].anuncio : '—', porAnuncio.slice(0, 5));
  }
  return out;
}
