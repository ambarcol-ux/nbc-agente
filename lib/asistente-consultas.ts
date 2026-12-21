// Consultas del asistente del jefe sobre lotes. Todo se calcula aquí, no en la IA: ella solo elige la consulta y redacta.
// Solo leen; ninguna cambia datos.
import { hoyBogota } from './lotes.ts';
import { pesos } from './planes.ts';
import type { Lote, VentaLote } from './lotes-servidor';

export type Abono = { contrato_id: string; valor: number; fecha: string; metodo: string };
export type Vendedor = { id: string; nombre: string };
export type Interesado = { nombre: string | null; wa_id: string; canal: string; temperatura: string; etapa: string; ultimo_mensaje_at: string | null };
export type DatosJefe = { hoy: string; proyectos: { id: string; nombre: string }[]; lotes: Lote[]; ventas: VentaLote[]; abonos: Abono[]; vendedores: Vendedor[]; telefonos: Map<string, string>; interesados: Interesado[] };

type Entrada = Record<string, unknown>;
const MAX = 40;
const texto = (e: Entrada, k: string) => (typeof e[k] === 'string' ? (e[k] as string).trim() : '');
const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Todas las palabras buscadas deben estar, sin importar tildes ni mayúsculas. */
const contiene = (donde: string, busca: string) => { const d = llano(donde); return llano(busca).split(/\s+/).filter(Boolean).every((p) => d.includes(p)); };
const clave = (t: string) => llano(t).replace(/^lote\s*/, '').replace(/[^a-z0-9]/g, '');
const suma = <T,>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);
const enRango = (f: string, e: Entrada) => (!texto(e, 'desde') || f >= texto(e, 'desde')) && (!texto(e, 'hasta') || f <= texto(e, 'hasta'));
/** Lista recortada, diciendo cuántos hay en total para que nadie crea que ya vio todo. */
const lista = <T,>(l: T[]) => ({ total: l.length, ...(l.length > MAX ? { aviso: `Se muestran ${MAX} de ${l.length}` } : {}), lista: l.slice(0, MAX) });
const dia = (iso: string) => hoyBogota(Date.parse(iso));
const ESTADO_VENTA = { separada: 'separado, falta confirmar', activa: 'vendido, pagando cuotas', pagada: 'vendido y pagado', anulada: 'anulada' } as const;
const vigente = (v: VentaLote) => v.estado !== 'anulada';
const vendida = (v: VentaLote) => v.estado === 'activa' || v.estado === 'pagada';

const nombreVendedores = (d: DatosJefe, v: VentaLote) => v.comisiones.map((c) => d.vendedores.find((x) => x.id === c.aliado_id)?.nombre ?? 'Vendedor').join(', ') || 'sin vendedor';
const fichaVenta = (d: DatosJefe, v: VentaLote) => ({
  venta: v.numero, lote: v.lote, proyecto: v.proyecto, cliente: v.cliente, telefono: telefono(d, v), vendedor: nombreVendedores(d, v), estado: ESTADO_VENTA[v.estado], fecha_separacion: dia(v.created_at),
  precio: pesos(v.precio), pagado: pesos(v.cartera.pagado), saldo: pesos(v.estado === 'anulada' ? 0 : v.cartera.saldo), promesa_firmada: v.firmada,
  ...(v.estado === 'separada' && v.separada_hasta ? { separado_hasta: v.separada_hasta } : {}), ...(v.motivo_anulacion ? { motivo_anulacion: v.motivo_anulacion } : {}),
});
const telefono = (d: DatosJefe, v: VentaLote) => (v.contacto_id ? d.telefonos.get(v.contacto_id) ?? null : null);

const PROYECTO = { type: 'string', description: 'Nombre o parte del nombre del proyecto. Vacío = todos.' };
const FECHA = (q: string) => ({ type: 'string', description: `${q}, en formato AAAA-MM-DD. Vacío = sin límite.` });

export const CONSULTAS: { name: string; description: string; propiedades: Record<string, unknown>; correr: (d: DatosJefe, e: Entrada) => unknown }[] = [
  {
    name: 'resumen', description: 'Panorama del negocio hoy: lotes disponibles, separados y vendidos por proyecto, valor por vender, cartera, mora, recaudo del mes y comisiones por pagar. Úsala para preguntas generales y para contar lotes.',
    propiedades: { proyecto: PROYECTO },
    correr: (d, e) => {
      const ps = d.proyectos.filter((p) => contiene(p.nombre, texto(e, 'proyecto')));
      const ids = new Set(ps.map((p) => p.id)), vs = d.ventas.filter((v) => vigente(v) && ids.has(v.proyecto_id ?? ''));
      const mes = d.hoy.slice(0, 7), contratos = new Set(d.ventas.filter((v) => ids.has(v.proyecto_id ?? '')).map((v) => v.contrato_id));
      const conMora = vs.filter((v) => v.cartera.mora > 0);
      return {
        proyectos: ps.map((p) => {
          const l = d.lotes.filter((x) => x.proyecto_id === p.id), n = (x: string) => l.filter((y) => y.estado === x);
          return { proyecto: p.nombre, lotes: l.length, disponibles: n('disponible').length, valor_disponibles: pesos(suma(n('disponible'), (x) => x.precio)), separados: n('separado').length, vendidos: n('vendido').length, no_se_ofrecen: n('bloqueado').length };
        }),
        valor_vendido: pesos(suma(vs.filter(vendida), (v) => v.precio)), recaudado_total: pesos(suma(vs, (v) => v.cartera.pagado)), recaudado_este_mes: pesos(suma(d.abonos.filter((a) => a.fecha.startsWith(mes) && contratos.has(a.contrato_id)), (a) => a.valor)),
        saldo_por_cobrar: pesos(suma(vs, (v) => v.cartera.saldo)), clientes_en_mora: conMora.length, valor_en_mora: pesos(suma(conMora, (v) => v.cartera.mora)),
        comisiones_ganadas_sin_pagar: pesos(suma(d.ventas.filter((v) => ids.has(v.proyecto_id ?? '')).flatMap((v) => v.comisiones), (c) => Math.max(0, c.liberado - c.pagado))),
      };
    },
  },
  {
    name: 'buscar_lotes', description: 'Lista lotes con área, precio, estado y comprador. Sirve para "qué lotes me quedan", "cuál es el más barato" o "quién compró el A-3".',
    propiedades: {
      proyecto: PROYECTO, lote: { type: 'string', description: 'Lote exacto, por ejemplo A-3. Vacío = todos.' },
      estado: { type: 'string', enum: ['todos', 'disponible', 'separado', 'vendido', 'bloqueado'] }, orden: { type: 'string', enum: ['numero', 'precio_menor', 'precio_mayor', 'area_mayor'] },
      precio_maximo: { type: 'number', description: 'En pesos. 0 = sin límite.' }, area_minima: { type: 'number', description: 'En m². 0 = sin límite.' },
    },
    correr: (d, e) => {
      const nom = new Map(d.proyectos.map((p) => [p.id, p.nombre])), max = Number(e.precio_maximo) || Infinity, min = Number(e.area_minima) || 0, est = texto(e, 'estado');
      const l = d.lotes.filter((x) => contiene(nom.get(x.proyecto_id) ?? '', texto(e, 'proyecto')) && (!texto(e, 'lote') || clave(x.etiqueta) === clave(texto(e, 'lote'))) && (!est || est === 'todos' || x.estado === est) && x.precio <= max && x.area >= min);
      const o = texto(e, 'orden');
      if (o === 'precio_menor') l.sort((a, b) => a.precio - b.precio); else if (o === 'precio_mayor') l.sort((a, b) => b.precio - a.precio); else if (o === 'area_mayor') l.sort((a, b) => b.area - a.area);
      return { valor_total: pesos(suma(l, (x) => x.precio)), ...lista(l.map((x) => {
        const v = d.ventas.find((y) => y.lote_id === x.id && vigente(y));
        return { lote: x.etiqueta, proyecto: nom.get(x.proyecto_id), area_m2: x.area, precio: pesos(x.precio), estado: x.estado, ...(v ? { cliente: v.cliente, venta: v.numero } : {}) };
      })) };
    },
  },
  {
    name: 'ventas', description: 'Ventas y separaciones con cliente, vendedor, precio, pagado y saldo. La fecha es el día en que se separó el lote. Sirve para "qué lotes he vendido", "cuánto vendimos este mes" o "qué ha vendido Paula".',
    propiedades: { proyecto: PROYECTO, desde: FECHA('Separado desde'), hasta: FECHA('Separado hasta'), estado: { type: 'string', enum: ['vendidas_y_separadas', 'vendidas', 'separadas', 'pagadas', 'anuladas'] }, cliente: { type: 'string', description: 'Nombre o parte. Vacío = todos.' }, vendedor: { type: 'string', description: 'Nombre o parte. Vacío = todos.' } },
    correr: (d, e) => {
      const est = texto(e, 'estado');
      const pasa = (v: VentaLote) => est === 'vendidas' ? vendida(v) : est === 'separadas' ? v.estado === 'separada' : est === 'pagadas' ? v.estado === 'pagada' : est === 'anuladas' ? v.estado === 'anulada' : vigente(v);
      const l = d.ventas.filter((v) => pasa(v) && contiene(v.proyecto, texto(e, 'proyecto')) && enRango(dia(v.created_at), e) && contiene(v.cliente, texto(e, 'cliente')) && contiene(nombreVendedores(d, v), texto(e, 'vendedor')));
      return { valor_total: pesos(suma(l, (v) => v.precio)), pagado_total: pesos(suma(l, (v) => v.cartera.pagado)), ...lista(l.map((v) => fichaVenta(d, v))) };
    },
  },
  {
    name: 'cuotas_sin_pagar', description: 'Quién debe cuotas: cliente, teléfono, lote, cuánto y desde cuándo. "vencidas" son las que ya pasaron su fecha (mora). "por_vencer" son las que vencen desde hoy; usa desde y hasta para una semana o un mes.',
    propiedades: { cuales: { type: 'string', enum: ['vencidas', 'por_vencer', 'todas'] }, desde: FECHA('Cuotas que vencen desde'), hasta: FECHA('Cuotas que vencen hasta'), proyecto: PROYECTO, cliente: { type: 'string', description: 'Nombre o parte. Vacío = todos.' } },
    correr: (d, e) => {
      const que = texto(e, 'cuales');
      const l = d.ventas.filter((v) => vigente(v) && contiene(v.proyecto, texto(e, 'proyecto')) && contiene(v.cliente, texto(e, 'cliente'))).map((v) => {
        const c = v.cartera.cuotas.filter((x) => x.falta > 0 && enRango(x.vence, e) && (que === 'vencidas' ? x.vence < d.hoy : que === 'por_vencer' ? x.vence >= d.hoy : true));
        return { v, c, debe: suma(c, (x) => x.falta) };
      }).filter((x) => x.c.length).sort((a, b) => a.c[0].vence.localeCompare(b.c[0].vence));
      return { clientes: new Set(l.map((x) => x.v.contacto_id ?? x.v.cliente)).size, valor_total: pesos(suma(l, (x) => x.debe)), ...lista(l.map(({ v, c, debe }) => ({
        cliente: v.cliente, telefono: telefono(d, v), lote: v.lote, proyecto: v.proyecto, venta: v.numero, cuotas: c.length, debe: pesos(debe), primera_vence: c[0].vence, ...(c[0].vence < d.hoy ? { dias_de_mora: Math.round((Date.parse(d.hoy) - Date.parse(c[0].vence)) / 864e5) } : {}),
        ultimo_pago: d.abonos.filter((a) => a.contrato_id === v.contrato_id).map((a) => a.fecha).sort().at(-1) ?? 'ninguno', vendedor: nombreVendedores(d, v),
      }))) };
    },
  },
  {
    name: 'pagos_recibidos', description: 'Dinero que entró por los lotes entre dos fechas, con cliente, lote y medio de pago.',
    propiedades: { desde: FECHA('Desde'), hasta: FECHA('Hasta'), proyecto: PROYECTO, cliente: { type: 'string', description: 'Nombre o parte. Vacío = todos.' } },
    correr: (d, e) => {
      const de = new Map(d.ventas.filter((v) => v.contrato_id).map((v) => [v.contrato_id!, v]));
      const l = d.abonos.filter((a) => { const v = de.get(a.contrato_id); return v && enRango(a.fecha, e) && contiene(v.cliente, texto(e, 'cliente')) && contiene(v.proyecto, texto(e, 'proyecto')); }).sort((a, b) => b.fecha.localeCompare(a.fecha));
      return { valor_total: pesos(suma(l, (a) => a.valor)), ...lista(l.map((a) => { const v = de.get(a.contrato_id)!; return { fecha: a.fecha, cliente: v.cliente, lote: v.lote, valor: pesos(a.valor), medio: a.metodo }; })) };
    },
  },
  {
    name: 'comisiones', description: 'Por vendedor: cuántos lotes vendió, valor vendido, comisión total, lo que ya ganó, lo pagado y lo que se le debe hoy. Sirve también para saber quién vende más.',
    propiedades: { vendedor: { type: 'string', description: 'Nombre o parte. Vacío = todos.' } },
    correr: (d, e) => {
      const l = d.vendedores.filter((a) => contiene(a.nombre, texto(e, 'vendedor'))).map((a) => {
        const vs = d.ventas.filter((v) => v.comisiones.some((c) => c.aliado_id === a.id)), cs = vs.flatMap((v) => v.comisiones.filter((c) => c.aliado_id === a.id)), ven = vs.filter(vendida);
        return { a, vs, cs, vendido: suma(ven, (v) => v.precio), n: ven.length, debe: suma(cs, (c) => Math.max(0, c.liberado - c.pagado)) };
      }).sort((x, y) => y.vendido - x.vendido);
      return { se_debe_hoy: pesos(suma(l, (x) => x.debe)), ...lista(l.map((x) => ({ vendedor: x.a.nombre, lotes_vendidos: x.n, valor_vendido: pesos(x.vendido), lotes_separados: x.vs.filter((v) => v.estado === 'separada').length, comision_total: pesos(suma(x.cs, (c) => c.valor)), ganada: pesos(suma(x.cs, (c) => c.liberado)), pagada: pesos(suma(x.cs, (c) => c.pagado)), se_le_debe_hoy: pesos(x.debe) }))) };
    },
  },
  {
    name: 'detalle_venta', description: 'Una venta completa con su plan de cuotas y sus comisiones. Busca por número de venta, lote o cliente.',
    propiedades: { venta: { type: 'number', description: 'Número de la venta. 0 si no se sabe.' }, lote: { type: 'string', description: 'Por ejemplo A-3, o vacío.' }, cliente: { type: 'string', description: 'Nombre o parte, o vacío.' } },
    correr: (d, e) => {
      const n = Number(e.venta) || 0, l = texto(e, 'lote'), c = texto(e, 'cliente');
      if (!n && !l && !c) return { error: 'Falta el número de venta, el lote o el cliente' };
      const h = d.ventas.filter((v) => (!n || v.numero === n) && (!l || clave(v.lote) === clave(l)) && contiene(v.cliente, c));
      const vig = h.filter(vigente), r = vig.length ? vig : h;
      if (r.length !== 1) return { aviso: r.length ? 'Hay varias ventas que coinciden; pide una por su número' : 'No hay ninguna venta que coincida', ...lista(r.map((v) => fichaVenta(d, v))) };
      const v = r[0];
      return { ...fichaVenta(d, v), en_mora: pesos(vigente(v) ? v.cartera.mora : 0), cuotas_pagadas: v.cartera.cuotas.filter((x) => x.falta <= 0).length, cuotas_total: v.cartera.cuotas.length,
        proximas_sin_pagar: v.cartera.cuotas.filter((x) => x.falta > 0).slice(0, 6).map((x) => ({ numero: x.numero, tipo: x.tipo, vence: x.vence, falta: pesos(x.falta) })),
        comisiones: v.comisiones.map((k) => ({ vendedor: d.vendedores.find((x) => x.id === k.aliado_id)?.nombre, total: pesos(k.valor), ganada: pesos(k.liberado), pagada: pesos(k.pagado) })) };
    },
  },
  {
    name: 'interesados', description: 'Personas del CRM que han escrito y todavía no han separado un lote, las más calientes primero. Sirve para "a quién debo llamar".',
    propiedades: { temperatura: { type: 'string', enum: ['todas', 'caliente', 'tibio', 'frio'] } },
    correr: (d, e) => {
      const t = texto(e, 'temperatura'), peso = (x: string) => ['caliente', 'tibio', 'frio'].indexOf(x);
      const l = d.interesados.filter((x) => !t || t === 'todas' || x.temperatura === t).sort((a, b) => peso(a.temperatura) - peso(b.temperatura) || (b.ultimo_mensaje_at ?? '').localeCompare(a.ultimo_mensaje_at ?? ''));
      return lista(l.map((x) => ({ nombre: x.nombre ?? 'sin nombre', telefono: x.canal === 'whatsapp' ? x.wa_id : null, canal: x.canal, temperatura: x.temperatura, etapa: x.etapa, ultimo_mensaje: x.ultimo_mensaje_at ? dia(x.ultimo_mensaje_at) : null })));
    },
  },
];

export function correrConsulta(d: DatosJefe, nombre: string, entrada: unknown) {
  const c = CONSULTAS.find((x) => x.name === nombre);
  if (!c) throw new Error(`No existe la consulta ${nombre}`);
  const e = (entrada && typeof entrada === 'object' ? entrada : {}) as Entrada;
  for (const k of ['desde', 'hasta']) if (texto(e, k) && !/^\d{4}-\d{2}-\d{2}$/.test(texto(e, k))) throw new Error(`La fecha "${k}" debe ir como AAAA-MM-DD`);
  return c.correr(d, e);
}

export const PREGUNTAS_JEFE = ['¿Qué lotes he vendido?', '¿Quién no ha pagado la cuota?', '¿Cuántos lotes tengo disponibles?', '¿Cuánto entró este mes?', '¿Cuánto les debo a los vendedores?'];

/** En la demo no se llama a la IA: se responden las preguntas de ejemplo con las mismas consultas. */
export function respuestaDemo(d: DatosJefe, pregunta: string) {
  type R = Record<string, string | number>;
  const p = llano(pregunta), q = (n: string, e: Entrada = {}) => correrConsulta(d, n, e) as R & { total: number; lista: R[] };
  if (/vendid|ventas/.test(p)) { const r = q('ventas', { estado: 'vendidas' }); return `Has vendido ${r.total} lotes por ${r.valor_total}:\n${r.lista.map((v) => `• ${v.lote}: ${v.cliente}, ${v.precio}. Saldo ${v.saldo}.`).join('\n')}`; }
  if (/pagado|debe la|mora|cuota/.test(p)) { const r = q('cuotas_sin_pagar', { cuales: 'vencidas' }); return r.total ? `${r.clientes} cliente(s) con cuotas vencidas por ${r.valor_total}:\n${r.lista.map((v) => `• ${v.cliente} (lote ${v.lote}): debe ${v.debe}, ${v.dias_de_mora} días de mora. Tel. ${v.telefono}.`).join('\n')}` : 'Nadie tiene cuotas vencidas.'; }
  if (/disponible|quedan/.test(p)) { const r = q('buscar_lotes', { estado: 'disponible' }); return `Tienes ${r.total} lotes disponibles por ${r.valor_total}.`; }
  if (/entro|recaud|ingres/.test(p)) { const r = q('pagos_recibidos', { desde: `${d.hoy.slice(0, 7)}-01`, hasta: d.hoy }); return `Este mes han entrado ${r.valor_total} en ${r.total} pagos.`; }
  if (/vendedor|comision/.test(p)) { const r = q('comisiones'); return `Hoy debes ${r.se_debe_hoy} en comisiones:\n${r.lista.map((v) => `• ${v.vendedor}: ${v.se_le_debe_hoy} (${v.lotes_vendidos} lotes vendidos)`).join('\n')}`; }
  return 'En la demostración solo respondo las preguntas de ejemplo. Con la IA conectada puedes preguntar con tus palabras.';
}
