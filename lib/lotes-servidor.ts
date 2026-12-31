// Lotes y comisiones en el servidor: une inventario, CRM, contratos, abonos, caja y aliados con lo propio del módulo.
import type { SupabaseClient } from '@supabase/supabase-js';
import { siguienteNumero } from './api';
import { registrarEnCaja } from './caja';
import { historial, llenar, type Clausula } from './contratos';
import { mover } from './inventario';
import type { Modulo } from './modulos';
import { pesos } from './planes';
import {
  CLAUSULAS_PROMESA, PROMESA_BASE, cartera, elegirRegla, esFecha, etiquetaLote, hoyBogota, liberado, planCuotas, sumarDias, textoLiberacion, textoPlan, valorComision,
  type Cuota, type EstadoLote, type Liberacion, type Regla,
} from './lotes';

type SB = SupabaseClient;
type Fila = Record<string, unknown>;

/** Lee todas las filas: Supabase devuelve máximo 1.000 por consulta y aquí las cuotas pasan de ahí con facilidad. */
export async function todas<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error?: { message: string } | null }>) {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await pagina(i, i + 999);
    if (error) { console.error('[lotes]', error.message); throw new Error('No se pudo leer la información'); }
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < 1000) return out;
  }
}

const firme = <T>(r: { data: T | null; error: { message: string } | null }, que: string): T => {
  if (r.error || !r.data) { console.error('[lotes]', que, r.error); throw new Error(`No se pudo ${que}`); }
  return r.data;
};

export type ConfigLotes = { plantilla_id: string | null; dias_separacion: number; plantilla_cuota: string | null; dias_antes: number; dias_mora: number; periodicidad: 'quincenal' | 'mensual'; retencion_pct: number };
export async function configLotes(sb: SB, negocioId: string): Promise<ConfigLotes> {
  const { data } = await sb.from('lotes_config').select('*').eq('negocio_id', negocioId).maybeSingle();
  return { plantilla_id: null, dias_separacion: 8, plantilla_cuota: null, dias_antes: 3, dias_mora: 7, periodicidad: 'mensual', retencion_pct: 0, ...(data ?? {}) };
}

export type Proyecto = { id: string; sede_id: string; nombre: string; ubicacion: string | null; descripcion: string | null; matricula: string | null; notaria: string | null; plano: string | null; separacion: number; inicial_pct: number; cuotas_max: number; interes_mensual_pct: number; publico: boolean };
export type Lote = { id: string; proyecto_id: string; manzana: string; numero: string; etiqueta: string; area: number; linderos: string | null; matricula: string | null; poligono: [number, number][] | null; bloqueado: boolean; precio: number; foto: string | null; descripcion: string | null; publico: boolean; estado: EstadoLote };

/** Lotes con su producto del inventario y su estado, que sale de la venta vigente. */
export async function cargarLotes(sb: SB, negocioId: string, proyectoId?: string) {
  type L = { producto_id: string; proyecto_id: string; manzana: string; numero: string; area_m2: number; linderos: string | null; matricula: string | null; poligono: [number, number][] | null; bloqueado: boolean; producto: { precio: number; foto_url: string | null; descripcion: string | null; publico: boolean; activo: boolean } | null };
  const [lotes, ventas] = await Promise.all([
    todas<L>((a, b) => {
      const q = sb.from('lotes').select('*, producto:productos(precio, foto_url, descripcion, publico, activo)').eq('negocio_id', negocioId);
      return (proyectoId ? q.eq('proyecto_id', proyectoId) : q).order('producto_id').range(a, b);
    }),
    todas<{ lote_id: string; estado: string }>((a, b) => sb.from('ventas_lote').select('id, lote_id, estado').eq('negocio_id', negocioId).neq('estado', 'anulada').order('id').range(a, b)),
  ]);
  const vigente = new Map(ventas.map((v) => [v.lote_id, v.estado]));
  const orden = new Intl.Collator('es', { numeric: true });
  return lotes.filter((l) => l.producto?.activo).map((l): Lote => {
    const v = vigente.get(l.producto_id);
    return { id: l.producto_id, proyecto_id: l.proyecto_id, manzana: l.manzana, numero: l.numero, etiqueta: etiquetaLote(l), area: Number(l.area_m2), linderos: l.linderos, matricula: l.matricula, poligono: l.poligono, bloqueado: l.bloqueado,
      precio: Number(l.producto!.precio), foto: l.producto!.foto_url, descripcion: l.producto!.descripcion, publico: l.producto!.publico,
      estado: v === 'separada' ? 'separado' : v ? 'vendido' : l.bloqueado ? 'bloqueado' : 'disponible' };
  }).sort((a, b) => orden.compare(a.manzana, b.manzana) || orden.compare(a.numero, b.numero));
}

type CuotaFila = Cuota & { id: string; venta_id: string; aviso_previo_at: string | null; aviso_mora_at: string | null };
export type ComisionVenta = { id: string; aliado_id: string; valor: number; detalle: string | null; liberacion: Liberacion; liberado: number; liquidado: number; pagado: number; porLiquidar: number };
export type VentaLote = {
  id: string; numero: number; lote_id: string; lote: string; proyecto_id: string | null; proyecto: string; contacto_id: string | null; contrato_id: string | null; venta_id: string | null; cliente: string; precio: number; descuento: number;
  estado: 'separada' | 'activa' | 'pagada' | 'anulada'; separada_hasta: string | null; motivo_anulacion: string | null; created_at: string; firmada: boolean; contratoAnulado: boolean;
  cartera: ReturnType<typeof cartera<CuotaFila>>; comisiones: ComisionVenta[];
};

/** Ventas con su cartera y sus comisiones al día. "hasta" limita los pagos y firmas que cuentan (para liquidar un periodo). */
export async function cargarVentas(sb: SB, negocioId: string, o: { hasta?: string } = {}): Promise<VentaLote[]> {
  const hoy = hoyBogota(), hasta = o.hasta ?? hoy;
  const de = <T>(tabla: string, columnas: string, orden = 'id') => todas<T>((a, b) => sb.from(tabla).select(columnas).eq('negocio_id', negocioId).order(orden).range(a, b));
  type V = Omit<VentaLote, 'cartera' | 'comisiones' | 'lote' | 'proyecto' | 'cliente' | 'firmada' | 'contratoAnulado'> & { cliente_nombre: string; contrato: { estado: string; firmado_at: string | null } | null };
  const [ventas, cuotas, abonos, comisiones, liquidaciones, items, lotes, proyectos] = await Promise.all([
    de<V>('ventas_lote', '*, contrato:contratos(estado, firmado_at)'),
    de<CuotaFila>('cuotas_lote', '*'),
    de<{ contrato_id: string; valor: number; fecha: string }>('abonos', 'id, contrato_id, valor, fecha'),
    de<{ id: string; venta_id: string; aliado_id: string; valor: number; detalle: string | null; liberacion: Liberacion }>('comisiones_lote', '*'),
    de<{ id: string; estado: string }>('liquidaciones_comision', 'id, estado'),
    // La llave de los ítems es doble: se ordena por las dos para que las páginas no se crucen
    todas<{ liquidacion_id: string; comision_id: string; valor: number }>((a, b) => sb.from('liquidacion_items').select('*').eq('negocio_id', negocioId).order('liquidacion_id').order('comision_id').range(a, b)),
    de<{ producto_id: string; proyecto_id: string; manzana: string; numero: string }>('lotes', 'producto_id, proyecto_id, manzana, numero', 'producto_id'),
    de<{ id: string; nombre: string }>('proyectos_lotes', 'id, nombre'),
  ]);
  const grupo = <T,>(l: T[], k: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of l) { const c = k(x); const g = m.get(c); if (g) g.push(x); else m.set(c, [x]); } return m; };
  const gCuotas = grupo(cuotas, (c) => c.venta_id), gAbonos = grupo(abonos.filter((a) => a.fecha <= hasta), (a) => a.contrato_id), gCom = grupo(comisiones, (c) => c.venta_id), gItems = grupo(items, (i) => i.comision_id);
  const estadoLiq = new Map(liquidaciones.map((l) => [l.id, l.estado])), gLote = new Map(lotes.map((l) => [l.producto_id, l])), nomProy = new Map(proyectos.map((p) => [p.id, p.nombre]));
  return ventas.map((v): VentaLote => {
    const l = gLote.get(v.lote_id);
    const pagado = (v.contrato_id ? gAbonos.get(v.contrato_id) ?? [] : []).reduce((s, a) => s + Number(a.valor), 0);
    const c = cartera((gCuotas.get(v.id) ?? []).map((x) => ({ ...x, valor: Number(x.valor) })), pagado, hoy);
    const firmadoAt = v.contrato?.estado === 'firmado' && v.contrato.firmado_at ? new Date(Date.parse(v.contrato.firmado_at) - 5 * 3600e3).toISOString().slice(0, 10) : null;
    return {
      id: v.id, numero: v.numero, lote_id: v.lote_id, lote: l ? etiquetaLote(l) : '—', proyecto_id: l?.proyecto_id ?? null, proyecto: nomProy.get(l?.proyecto_id ?? '') ?? '', contacto_id: v.contacto_id, contrato_id: v.contrato_id, venta_id: v.venta_id,
      cliente: v.cliente_nombre, precio: Number(v.precio), descuento: Number(v.descuento), estado: v.estado, separada_hasta: v.separada_hasta, motivo_anulacion: v.motivo_anulacion, created_at: v.created_at,
      firmada: !!firmadoAt, contratoAnulado: v.contrato?.estado === 'anulado', cartera: c,
      comisiones: (gCom.get(v.id) ?? []).map((k) => {
        const its = (gItems.get(k.id) ?? []).filter((i) => estadoLiq.get(i.liquidacion_id) !== 'anulada');
        const suma = (e?: string) => its.filter((i) => !e || estadoLiq.get(i.liquidacion_id) === e).reduce((s, i) => s + Number(i.valor), 0);
        const liquidado = suma(), valor = Number(k.valor);
        // Venta anulada: no se libera nada más; lo ya liquidado queda como está
        const lib = v.estado === 'anulada' ? liquidado : liberado(valor, k.liberacion, pagado, c.total, !!firmadoAt && firmadoAt <= hasta);
        return { id: k.id, aliado_id: k.aliado_id, valor: v.estado === 'anulada' ? liquidado : valor, detalle: k.detalle, liberacion: k.liberacion, liberado: lib, liquidado, pagado: suma('pagada'), porLiquidar: Math.max(0, lib - liquidado) };
      }),
    };
  }).sort((a, b) => b.numero - a.numero);
}

export type DatosVentaLote = {
  loteId: string; contactoId?: string | null; nombre: string; telefono: string | null; documento: string | null; correo: string | null;
  descuento: number; separacion: number; inicial: number; cuotas: number; interesPct: number; fechaInicial: string; primeraCuota: string; diasSeparacion: number; fechaEscritura: string | null;
  vendedores: { aliadoId: string; pct: number | null }[];
};

/** Separa un lote: comprador en el CRM, plan de cuotas, promesa en borrador y comisión de cada persona. Si algo falla, no queda nada a medias. */
export async function crearVenta(sb: SB, negocio: { id: string; nombre: string }, modulos: Set<Modulo>, d: DatosVentaLote, userId: string | null) {
  const nid = negocio.id, hoy = hoyBogota();
  if (!modulos.has('inventario') || !modulos.has('contratos')) throw new Error('Para vender lotes activa también Inventario y Contratos');
  if (!d.nombre.trim() && !d.contactoId) throw new Error('Escribe el nombre del comprador');
  if (!esFecha(d.fechaInicial) || !esFecha(d.primeraCuota)) throw new Error('Revisa las fechas del plan de pagos');
  const lote = (await cargarLotes(sb, nid)).find((l) => l.id === d.loteId);
  if (!lote) throw new Error('No encontramos ese lote');
  if (lote.estado !== 'disponible') throw new Error(`El lote ${lote.etiqueta} ya no está disponible`);
  const proyecto = firme(await sb.from('proyectos_lotes').select('*').eq('id', lote.proyecto_id).eq('negocio_id', nid).maybeSingle(), 'leer el proyecto') as Proyecto;
  if (d.descuento < 0 || d.descuento >= lote.precio) throw new Error('El descuento no es válido');
  const precio = lote.precio - d.descuento;
  const plan = planCuotas({ precio, separacion: d.separacion, inicial: d.inicial, cuotas: d.cuotas, interesPct: d.interesPct, hoy, fechaInicial: d.fechaInicial, primeraCuota: d.primeraCuota });
  const total = plan.reduce((s, c) => s + c.valor, 0);

  // Vendedores y su comisión, con la regla vigente hoy
  const unicos = d.vendedores.filter((v, i, l) => v.aliadoId && l.findIndex((x) => x.aliadoId === v.aliadoId) === i);
  let comisiones: { aliado_id: string; valor: number; detalle: string; liberacion: Liberacion }[] = [];
  if (unicos.length) {
    if (!modulos.has('aliados')) throw new Error('Para asignar vendedores activa el módulo Aliados y referidos');
    const [{ data: als }, { data: reglas }] = await Promise.all([
      sb.from('aliados').select('id, nombre, comision_pct').eq('negocio_id', nid).eq('activo', true).in('id', unicos.map((v) => v.aliadoId)),
      sb.from('reglas_comision').select('*').eq('negocio_id', nid),
    ]);
    comisiones = unicos.map((v) => {
      const a = (als ?? []).find((x) => x.id === v.aliadoId);
      if (!a) throw new Error('Un vendedor ya no está activo');
      if (v.pct !== null && !(v.pct >= 0 && v.pct <= 100)) throw new Error('Revisa el porcentaje de comisión');
      const base = elegirRegla((reglas ?? []) as Regla[], a.id, lote.proyecto_id, Number(a.comision_pct));
      const r = v.pct !== null ? { ...base, tipo: 'pct' as const, valor: v.pct } : base;
      return { aliado_id: a.id, valor: valorComision(r, precio), detalle: `${r.tipo === 'pct' ? `${Number(r.valor)} %` : 'valor fijo'}, ${textoLiberacion(r.liberacion)}`, liberacion: r.liberacion };
    });
    if (comisiones.reduce((s, c) => s + c.valor, 0) > precio) throw new Error('Las comisiones suman más que el precio del lote');
  }

  // Comprador: el del CRM, o uno nuevo con su celular
  let contacto: { id: string; nombre: string | null; wa_id: string; canal: string } | null = null;
  if (d.contactoId) contacto = (await sb.from('contactos').select('id, nombre, wa_id, canal').eq('id', d.contactoId).eq('negocio_id', nid).maybeSingle()).data;
  else if (d.telefono) contacto = (await sb.from('contactos').select('id, nombre, wa_id, canal').eq('negocio_id', nid).eq('canal', 'whatsapp').eq('wa_id', d.telefono).maybeSingle()).data;
  if (!contacto) {
    if (d.contactoId) throw new Error('No encontramos ese cliente en el CRM');
    if (!d.telefono) throw new Error('Escribe el celular del comprador (10 números)');
    contacto = firme(await sb.from('contactos').insert({ negocio_id: nid, canal: 'whatsapp', wa_id: d.telefono, nombre: d.nombre.trim(), origen: 'lotes', etapa: 'negociando', temperatura: 'caliente', en_humano: false, aliado_id: unicos[0]?.aliadoId ?? null }).select('id, nombre, wa_id, canal').single(), 'crear el comprador en el CRM');
  }
  const nombre = d.nombre.trim() || contacto.nombre || 'Comprador';
  const telefono = d.telefono ?? (contacto.canal === 'whatsapp' ? contacto.wa_id : null);

  // Primero se aparta el lote: el índice único impide que dos personas lo separen a la vez
  let venta: { id: string; numero: number } | null = null;
  for (let intento = 0; intento < 4 && !venta; intento++) {
    const { data, error } = await sb.from('ventas_lote').insert({ negocio_id: nid, numero: await siguienteNumero(sb, 'ventas_lote', nid), lote_id: lote.id, contacto_id: contacto.id, cliente_nombre: nombre, precio_lista: lote.precio, descuento: d.descuento, precio, total,
      interes_mensual_pct: d.interesPct, fecha_escritura: d.fechaEscritura, estado: 'separada', separada_hasta: sumarDias(hoy, d.diasSeparacion), user_id: userId, contrato_id: null, venta_id: null }).select('id, numero').single();
    if (data) venta = data;
    else if (error?.message.includes('ventas_lote_una_vigente')) throw new Error(`El lote ${lote.etiqueta} lo acaban de separar`);
    else if (error?.code !== '23505') firme({ data: null, error }, 'guardar la venta');
  }
  if (!venta) throw new Error('No se pudo numerar la venta, intenta de nuevo');

  let contratoId: string | null = null, descontado = false;
  try {
    await mover(sb, nid, { producto_id: lote.id, sede_id: proyecto.sede_id, tipo: 'salida', cantidad: 1, nota: `Lote separado para ${nombre}`, origen: 'venta', user_id: userId });
    descontado = true;
    const cfg = await configLotes(sb, nid);
    const { data: pl } = cfg.plantilla_id ? await sb.from('plantillas_contrato').select('id, cuerpo, clausulas').eq('id', cfg.plantilla_id).eq('negocio_id', nid).maybeSingle() : { data: null };
    const numero = await siguienteNumero(sb, 'contratos', nid);
    const cuerpo = llenar(pl?.cuerpo ?? PROMESA_BASE, {
      negocio: negocio.nombre, cliente: nombre, documento: d.documento ?? '', telefono: telefono ?? '', correo: d.correo ?? '', detalle: `Lote ${lote.etiqueta}, ${proyecto.nombre}`, valor: pesos(precio), total: pesos(total),
      fecha: new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long' }), numero: String(numero), lote: lote.etiqueta, proyecto: proyecto.nombre, ubicacion: proyecto.ubicacion ?? '', area: String(lote.area),
      matricula: lote.matricula ?? proyecto.matricula ?? '', linderos: lote.linderos ?? '', plan: textoPlan(plan), notaria: proyecto.notaria ?? '', fecha_escritura: d.fechaEscritura ?? '',
    });
    const contrato = firme(await sb.from('contratos').insert({ negocio_id: nid, numero, sede_id: proyecto.sede_id, contacto_id: contacto.id, plantilla_id: pl?.id ?? null, cliente_nombre: nombre, cliente_documento: d.documento, cliente_telefono: telefono, cliente_correo: d.correo,
      detalle: `Lote ${lote.etiqueta}, ${proyecto.nombre}`, valor: total, cuerpo, clausulas: (pl?.clausulas as Clausula[] | undefined) ?? CLAUSULAS_PROMESA, estado: 'borrador', token_firma: crypto.randomUUID().replace(/-/g, ''), firma_png: null, firmado_at: null, firmado_ip: null }).select('id').single(), 'crear la promesa') as { id: string };
    contratoId = contrato.id;
    const guardar = async (tabla: string, filas: Fila[], que: string) => { if (!filas.length) return; const { error } = await sb.from(tabla).insert(filas); if (error) firme({ data: null, error }, que); };
    await guardar('cuotas_lote', plan.map((c) => ({ ...c, negocio_id: nid, venta_id: venta!.id, aviso_previo_at: null, aviso_mora_at: null })), 'guardar el plan de cuotas');
    await guardar('comisiones_lote', comisiones.map((c) => ({ ...c, negocio_id: nid, venta_id: venta!.id })), 'guardar las comisiones');
    const { error } = await sb.from('ventas_lote').update({ contrato_id: contratoId }).eq('id', venta.id);
    if (error) firme({ data: null, error }, 'unir la promesa con la venta');
    await historial(sb, nid, contratoId, 'Creado', `Venta de lote ${venta.numero} · ${pesos(total)}`);
  } catch (e) {
    await sb.from('ventas_lote').delete().eq('id', venta.id);
    if (contratoId) await sb.from('contratos').delete().eq('id', contratoId);
    if (descontado) await mover(sb, nid, { producto_id: lote.id, sede_id: proyecto.sede_id, tipo: 'entrada', cantidad: 1, nota: 'No se completó la separación', origen: 'venta', user_id: userId });
    throw e;
  }
  await sb.from('contactos').update({ etapa: 'negociando', temperatura: 'caliente' }).eq('id', contacto.id).neq('etapa', 'ganado');
  return venta;
}

/**
 * Pone la venta en su estado según los pagos y la firma. Se confirma cuando firma la promesa o completa la cuota inicial,
 * y ahí entra al CRM como venta ganada. La llaman los pagos, la firma y la tarea diaria.
 */
export async function sincronizarVenta(sb: SB, negocioId: string, ventaId: string, confirmar = false) {
  const v = (await cargarVentas(sb, negocioId)).find((x) => x.id === ventaId);
  if (!v || v.estado === 'anulada') return;
  const inicialLista = v.cartera.cuotas.filter((c) => c.tipo !== 'cuota').every((c) => c.falta <= 0) && v.cartera.pagado > 0;
  const nuevo = v.cartera.saldo <= 0 ? 'pagada' : v.estado !== 'separada' || confirmar || v.firmada || inicialLista ? 'activa' : 'separada';
  if (nuevo === v.estado) return;
  // El filtro por el estado anterior evita que dos procesos la confirmen a la vez
  const { data: cambio } = await sb.from('ventas_lote').update({ estado: nuevo }).eq('id', v.id).eq('estado', v.estado).select('id');
  if (!cambio?.length || v.estado !== 'separada' || !v.contacto_id) return;
  const { data: reg } = await sb.from('ventas').insert({ negocio_id: negocioId, contacto_id: v.contacto_id, valor: v.precio, por: 'humano', recuperada: false }).select('id').single();
  if (reg) await sb.from('ventas_lote').update({ venta_id: reg.id }).eq('id', v.id);
  await sb.from('contactos').update({ etapa: 'ganado', valor_venta: v.precio }).eq('id', v.contacto_id);
  // El referido queda como compra; su comisión se lleva aquí y no en Aliados, para no pagarla dos veces
  await sb.from('referidos_aliado').update({ estado: 'compro', valor_venta: v.precio, comision: 0 }).eq('negocio_id', negocioId).eq('contacto_id', v.contacto_id).eq('estado', 'referido');
}

/** Registra un pago como abono del contrato y lo lleva a la caja. */
export async function registrarPago(sb: SB, negocioId: string, modulos: Set<Modulo>, ventaId: string, p: { valor: number; metodo: string; fecha?: string; nota?: string | null; origen?: string }) {
  const v = (await cargarVentas(sb, negocioId)).find((x) => x.id === ventaId);
  if (!v || !v.contrato_id) throw new Error('No encontramos esa venta');
  if (v.estado === 'anulada') throw new Error('La venta está anulada');
  const hoy = hoyBogota(), fecha = p.fecha || hoy;
  if (!(p.valor > 0)) throw new Error('Escribe el valor del pago');
  if (p.valor > v.cartera.saldo) throw new Error(`El saldo es ${pesos(v.cartera.saldo)}: el pago no puede ser mayor`);
  if (!esFecha(fecha) || fecha > hoy) throw new Error('La fecha del pago no es válida');
  const metodo = ['efectivo', 'transferencia', 'tarjeta'].includes(p.metodo) ? p.metodo : 'otro';
  const { data: c } = await sb.from('contratos').select('sede_id').eq('id', v.contrato_id).maybeSingle();
  const a = firme(await sb.from('abonos').insert({ negocio_id: negocioId, contrato_id: v.contrato_id, valor: p.valor, metodo, fecha, nota: p.nota ?? null }).select('id').single(), 'registrar el pago') as { id: string };
  await historial(sb, negocioId, v.contrato_id, 'Abono', `${pesos(p.valor)} en ${metodo}`);
  await registrarEnCaja(sb, negocioId, modulos.has('caja'), { tipo: 'ingreso', categoria: 'Lotes', valor: p.valor, metodo, fecha, sede_id: c?.sede_id ?? null, descripcion: `Pago lote ${v.lote} · ${v.cliente}`, origen: p.origen ?? 'abono', origen_id: a.id });
  await sincronizarVenta(sb, negocioId, ventaId);
}

/** Anula la venta: libera el lote, anula la promesa y detiene las comisiones. Las devoluciones de dinero las decide el negocio. */
export async function anularVenta(sb: SB, negocioId: string, ventaId: string, motivo: string, userId: string | null) {
  if (!motivo.trim()) throw new Error('Escribe el motivo');
  const { data: v } = await sb.from('ventas_lote').select('id, lote_id, contrato_id, venta_id, contacto_id, cliente_nombre, estado, numero').eq('id', ventaId).eq('negocio_id', negocioId).maybeSingle();
  if (!v || v.estado === 'anulada') return;
  const { data: hecho } = await sb.from('ventas_lote').update({ estado: 'anulada', motivo_anulacion: motivo.trim(), anulada_at: new Date().toISOString(), venta_id: null }).eq('id', v.id).eq('estado', v.estado).select('id');
  if (!hecho?.length) return;
  const { data: l } = await sb.from('lotes').select('proyecto_id').eq('producto_id', v.lote_id).maybeSingle();
  const { data: pr } = await sb.from('proyectos_lotes').select('sede_id').eq('id', l?.proyecto_id).maybeSingle();
  if (pr) await mover(sb, negocioId, { producto_id: v.lote_id, sede_id: pr.sede_id, tipo: 'entrada', cantidad: 1, nota: `Venta ${v.numero} anulada: ${motivo.trim()}`, origen: 'venta', user_id: userId });
  if (v.contrato_id) { await sb.from('contratos').update({ estado: 'anulado' }).eq('id', v.contrato_id); await historial(sb, negocioId, v.contrato_id, 'Anulado', motivo.trim()); }
  if (v.venta_id) await sb.from('ventas').delete().eq('id', v.venta_id).eq('negocio_id', negocioId);
  if (v.contacto_id) await sb.from('contactos').update({ etapa: 'interesado', valor_venta: null }).eq('id', v.contacto_id).eq('negocio_id', negocioId);
}

/** Crea la liquidación de cada vendedor con lo ganado hasta esa fecha que no esté en otra liquidación. */
export async function generarLiquidaciones(sb: SB, negocioId: string, hasta: string) {
  const [ventas, cfg] = await Promise.all([cargarVentas(sb, negocioId, { hasta }), configLotes(sb, negocioId)]);
  const porAliado = new Map<string, { comision_id: string; valor: number }[]>();
  for (const v of ventas) for (const c of v.comisiones) if (c.porLiquidar > 0) porAliado.set(c.aliado_id, [...(porAliado.get(c.aliado_id) ?? []), { comision_id: c.id, valor: c.porLiquidar }]);
  let creadas = 0;
  for (const [aliado_id, items] of porAliado) {
    const { count } = await sb.from('liquidaciones_comision').select('id', { count: 'exact', head: true }).eq('aliado_id', aliado_id).eq('hasta', hasta).neq('estado', 'anulada');
    if (count) continue; // ese corte ya se hizo; lo nuevo va en el siguiente
    const bruto = items.reduce((s, i) => s + i.valor, 0), retencion = Math.round((bruto * Number(cfg.retencion_pct)) / 100);
    const { data: l, error } = await sb.from('liquidaciones_comision').insert({ negocio_id: negocioId, aliado_id, hasta, bruto, retencion, neto: bruto - retencion, estado: 'pendiente', metodo: null, pagada_at: null }).select('id').single();
    if (!l) { if (error?.code !== '23505') console.error('[liquidacion]', aliado_id, error); continue; }
    const { error: e2 } = await sb.from('liquidacion_items').insert(items.map((i) => ({ ...i, liquidacion_id: l.id, negocio_id: negocioId })));
    if (e2) { console.error('[liquidacion]', e2); await sb.from('liquidaciones_comision').delete().eq('id', l.id); continue; }
    creadas++;
  }
  return creadas;
}

export async function pagarLiquidacion(sb: SB, negocioId: string, modulos: Set<Modulo>, id: string, metodo: string) {
  const m = ['efectivo', 'transferencia', 'tarjeta'].includes(metodo) ? metodo : 'otro';
  const { data } = await sb.from('liquidaciones_comision').update({ estado: 'pagada', metodo: m, pagada_at: new Date().toISOString() }).eq('id', id).eq('negocio_id', negocioId).eq('estado', 'pendiente').select('id, aliado_id, neto, hasta');
  const l = data?.[0];
  if (!l) return;
  const { data: a } = await sb.from('aliados').select('nombre').eq('id', l.aliado_id).maybeSingle();
  if (Number(l.neto) > 0) await registrarEnCaja(sb, negocioId, modulos.has('caja'), { tipo: 'gasto', categoria: 'Comisiones', valor: Number(l.neto), metodo: m, descripcion: `Comisiones de ${a?.nombre ?? 'vendedor'} hasta ${l.hasta}`, origen: 'comision', origen_id: l.id });
}

/** Resumen de los proyectos para la IA: el inventario lista máximo 150 productos y un proyecto puede tener más. */
export async function textoLotes(sb: SB, negocioId: string) {
  const [{ data: ps }, lotes] = await Promise.all([sb.from('proyectos_lotes').select('id, nombre, ubicacion, descripcion, separacion, inicial_pct, cuotas_max, interes_mensual_pct').eq('negocio_id', negocioId).eq('publico', true).order('nombre'), cargarLotes(sb, negocioId)]);
  if (!ps?.length) return '';
  const rango = (n: number[], f: (x: number) => string) => { const a = Math.min(...n), b = Math.max(...n); return a === b ? f(a) : `${f(a)} a ${f(b)}`; };
  return ps.map((p) => {
    const d = lotes.filter((l) => l.proyecto_id === p.id && l.estado === 'disponible' && l.publico);
    return `- ${p.nombre}${p.ubicacion ? ` (${p.ubicacion})` : ''}: ${d.length ? `${d.length} lotes disponibles, de ${rango(d.map((l) => l.area), (x) => `${x} m²`)}, ${rango(d.map((l) => l.precio), pesos)}` : 'sin lotes disponibles'}. Se separa con ${pesos(Number(p.separacion))}, cuota inicial desde ${Number(p.inicial_pct)} % y hasta ${p.cuotas_max} cuotas mensuales${Number(p.interes_mensual_pct) ? ` con interés de ${Number(p.interes_mensual_pct)} % mensual` : ' sin intereses'}.${p.descripcion ? ` ${p.descripcion.slice(0, 300)}` : ''}`;
  }).join('\n') + `\nPlano con lotes disponibles y simulador de cuotas: ${process.env.NEXT_PUBLIC_SITIO_URL ?? ''}/lotes/${negocioId}`;
}
