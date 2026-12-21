'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { conModulo } from '@/lib/api';
import { celular } from '@/lib/qr';
import { mover } from '@/lib/inventario';
import { CLAUSULAS_PROMESA, PROMESA_BASE, esFecha, hoyBogota, leerHitos, leerLotes, poligonoValido, sumarMeses, type Liberacion } from '@/lib/lotes';
import { anularVenta, cargarLotes, configLotes, crearVenta, generarLiquidaciones, pagarLiquidacion, registrarPago, sincronizarVenta } from '@/lib/lotes-servidor';

type P = NonNullable<Awaited<ReturnType<typeof conModulo>>>;
const texto = (f: FormData, k: string, max = 200) => String(f.get(k) || '').trim().slice(0, max) || null;
const num = (f: FormData, k: string, min = 0, max = 1e12) => { const n = Number(f.get(k) || 0); if (!Number.isFinite(n) || n < min || n > max) throw new Error('Revisa los números del formulario'); return n; };
const falla = (error: { message: string } | null, que: string) => { if (error) { console.error('[lotes]', que, error); throw new Error(que); } };

/** Corre la acción y vuelve a la página: con el error a la vista si algo no salió. */
async function hacer(negocioId: string, volver: string, fn: (p: P) => Promise<string | void>) {
  const p = await conModulo(negocioId, 'lotes');
  if (!p) return;
  const base = `/panel/${negocioId}/lotes`;
  let destino = `${base}${volver}`;
  try { destino = (await fn(p)) ?? destino; }
  catch (e) { destino += `${volver.includes('?') ? '&' : '?'}error=${encodeURIComponent((e as Error).message)}`; }
  revalidatePath(base, 'layout');
  redirect(destino);
}
const usuarioDe = async (p: P) => (await p.sb.auth.getUser()).data.user?.id ?? null;

export async function guardarProyecto(nid: string, f: FormData) {
  const id = texto(f, 'id');
  await hacer(nid, `?v=ajustes${id ? `&p=${id}` : ''}`, async (p) => {
    const sede = texto(f, 'sede_id');
    const { data: s } = await p.sb.from('sedes').select('id').eq('id', sede).eq('negocio_id', nid).maybeSingle();
    if (!s) throw new Error('Elige la sede del proyecto');
    const fila = { nombre: texto(f, 'nombre'), ubicacion: texto(f, 'ubicacion'), descripcion: texto(f, 'descripcion', 1000), matricula: texto(f, 'matricula'), notaria: texto(f, 'notaria'), separacion: num(f, 'separacion'), inicial_pct: num(f, 'inicial_pct', 0, 100),
      cuotas_max: Math.round(num(f, 'cuotas_max', 0, 240)), interes_mensual_pct: num(f, 'interes_mensual_pct', 0, 5), publico: f.get('publico') === 'on' };
    if (!fila.nombre) throw new Error('Escribe el nombre del proyecto');
    // La sede no cambia después: ahí están las existencias de sus lotes
    if (id) { falla((await p.sb.from('proyectos_lotes').update(fila).eq('id', id).eq('negocio_id', nid)).error, 'No se pudo guardar el proyecto'); return; }
    const { data, error } = await p.sb.from('proyectos_lotes').insert({ ...fila, negocio_id: nid, sede_id: s.id, plano: null }).select('id').single();
    falla(error, error?.message.includes('duplicate') ? 'Ya hay un proyecto con ese nombre' : 'No se pudo crear el proyecto');
    return `/panel/${nid}/lotes?v=ajustes&p=${data!.id}`;
  });
}

/** Carga de lotes: cada uno queda como producto del inventario con una unidad. */
export async function agregarLotes(nid: string, proyectoId: string, f: FormData) {
  await hacer(nid, `?v=ajustes&p=${proyectoId}`, async (p) => {
    if (!p.modulos.has('inventario')) throw new Error('Activa el módulo Inventario para cargar lotes');
    const nuevos = leerLotes(String(f.get('lotes') || ''));
    if (!nuevos.length) throw new Error('Pega al menos un lote');
    const { data: pr } = await p.sb.from('proyectos_lotes').select('id, nombre, sede_id').eq('id', proyectoId).eq('negocio_id', nid).maybeSingle();
    if (!pr) throw new Error('No encontramos el proyecto');
    const ya = new Set((await cargarLotes(p.sb, nid, proyectoId)).map((l) => `${l.manzana}|${l.numero}`));
    const rep = nuevos.find((l) => ya.has(`${l.manzana}|${l.numero}`));
    if (rep) throw new Error(`El lote ${rep.manzana ? `${rep.manzana}-` : ''}${rep.numero} ya existe`);
    const filas = nuevos.map((l) => ({ ...l, id: crypto.randomUUID() }));
    const { error } = await p.sb.from('productos').insert(filas.map((l) => ({ id: l.id, negocio_id: nid, nombre: `Lote ${l.manzana ? `${l.manzana}-` : ''}${l.numero} · ${pr.nombre}`, sku: null, categoria: pr.nombre, descripcion: `${l.area} m²`, modo: 'venta', precio: l.precio, costo: 0, stock_minimo: 0, foto_url: null, publico: true, activo: true })));
    falla(error, 'No se pudieron crear los lotes en el inventario');
    const { error: e2 } = await p.sb.from('lotes').insert(filas.map((l) => ({ producto_id: l.id, negocio_id: nid, proyecto_id: pr.id, manzana: l.manzana, numero: l.numero, area_m2: l.area, linderos: null, matricula: null, poligono: null, bloqueado: false })));
    const { error: e3 } = e2 ? { error: e2 } : await p.sb.from('existencias').insert(filas.map((l) => ({ producto_id: l.id, sede_id: pr.sede_id, negocio_id: nid, cantidad: 1, en_mantenimiento: 0 })));
    if (e3) { await p.sb.from('productos').delete().in('id', filas.map((l) => l.id)); falla(e3, 'No se pudieron guardar los lotes'); }
    await p.sb.from('movimientos_inventario').insert(filas.map((l) => ({ negocio_id: nid, producto_id: l.id, sede_id: pr.sede_id, sede_destino_id: null, tipo: 'entrada', cantidad: 1, nota: 'Lote cargado', origen: 'manual' })));
  });
}

export async function editarLote(nid: string, loteId: string, volver: string, f: FormData) {
  await hacer(nid, volver, async (p) => {
    const precio = num(f, 'precio', 1), area = num(f, 'area');
    falla((await p.sb.from('lotes').update({ area_m2: area, linderos: texto(f, 'linderos', 1000), matricula: texto(f, 'matricula'), bloqueado: f.get('bloqueado') === 'on' }).eq('producto_id', loteId).eq('negocio_id', nid)).error, 'No se pudo guardar el lote');
    falla((await p.sb.from('productos').update({ precio, descripcion: texto(f, 'descripcion', 500), foto_url: texto(f, 'foto_url', 1000) }).eq('id', loteId).eq('negocio_id', nid)).error, 'No se pudo guardar el precio');
  });
}

/** Quita del plano un lote que nunca se ha vendido. */
export async function quitarLote(nid: string, loteId: string, volver: string) {
  await hacer(nid, volver, async (p) => {
    const { count } = await p.sb.from('ventas_lote').select('id', { count: 'exact', head: true }).eq('lote_id', loteId).eq('negocio_id', nid);
    if (count) throw new Error('Ese lote tiene ventas en su historial. Bloquéalo en lugar de quitarlo.');
    const { data: l } = await p.sb.from('lotes').select('proyecto_id').eq('producto_id', loteId).eq('negocio_id', nid).maybeSingle();
    const { data: pr } = await p.sb.from('proyectos_lotes').select('sede_id').eq('id', l?.proyecto_id).maybeSingle();
    if (!l || !pr) return;
    await mover(p.sb, nid, { producto_id: loteId, sede_id: pr.sede_id, tipo: 'salida', cantidad: 1, nota: 'Lote quitado', user_id: await usuarioDe(p) });
    falla((await p.sb.from('lotes').delete().eq('producto_id', loteId).eq('negocio_id', nid)).error, 'No se pudo quitar el lote');
    await p.sb.from('productos').update({ activo: false }).eq('id', loteId).eq('negocio_id', nid);
  });
}

export async function subirPlano(nid: string, proyectoId: string, imagen: string): Promise<{ error?: string }> {
  const p = await conModulo(nid, 'lotes');
  if (!p) return { error: 'No tienes permiso' };
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(imagen) || imagen.length > 700_000) return { error: 'La imagen no es válida o es muy pesada' };
  const { error } = await p.sb.from('proyectos_lotes').update({ plano: imagen }).eq('id', proyectoId).eq('negocio_id', nid);
  revalidatePath(`/panel/${nid}/lotes`, 'layout');
  return error ? { error: 'No se pudo guardar el plano' } : {};
}

export async function dibujarLote(nid: string, loteId: string, puntos: [number, number][] | null): Promise<{ error?: string }> {
  const p = await conModulo(nid, 'lotes');
  if (!p) return { error: 'No tienes permiso' };
  if (puntos !== null && !poligonoValido(puntos)) return { error: 'Marca al menos 3 esquinas' };
  const { error } = await p.sb.from('lotes').update({ poligono: puntos }).eq('producto_id', loteId).eq('negocio_id', nid);
  revalidatePath(`/panel/${nid}/lotes`, 'layout');
  return error ? { error: 'No se pudo guardar el lote' } : {};
}

export async function separarLote(nid: string, f: FormData) {
  const lote = String(f.get('lote_id') || '');
  await hacer(nid, `?v=vender&l=${lote}`, async (p) => {
    const tel = texto(f, 'telefono'), numero = tel ? celular(tel) : null;
    if (tel && !numero) throw new Error('El celular debe tener 10 números');
    const escritura = texto(f, 'fecha_escritura');
    if (escritura && !esFecha(escritura)) throw new Error('La fecha de escritura no es válida');
    const pcts = f.getAll('vendedor_pct').map(String), fechaInicial = texto(f, 'fecha_inicial') ?? hoyBogota();
    const v = await crearVenta(p.sb, p.negocio, p.modulos, {
      loteId: lote, contactoId: texto(f, 'contacto_id'), nombre: texto(f, 'nombre') ?? '', telefono: numero, documento: texto(f, 'documento'), correo: texto(f, 'correo'),
      descuento: num(f, 'descuento'), separacion: num(f, 'separacion'), inicial: num(f, 'inicial'), cuotas: Math.round(num(f, 'cuotas', 0, 240)), interesPct: num(f, 'interes', 0, 5),
      fechaInicial, primeraCuota: texto(f, 'primera_cuota') ?? sumarMeses(fechaInicial, 1), diasSeparacion: (await configLotes(p.sb, nid)).dias_separacion, fechaEscritura: escritura,
      vendedores: f.getAll('vendedor').map(String).map((aliadoId, i) => ({ aliadoId, pct: pcts[i]?.trim() ? Number(pcts[i]) : null })).filter((x) => x.aliadoId),
    }, await usuarioDe(p));
    return `/panel/${nid}/lotes/venta/${v.id}`;
  });
}

export async function pagar(nid: string, ventaId: string, f: FormData) {
  await hacer(nid, `/venta/${ventaId}`, async (p) => { await registrarPago(p.sb, nid, p.modulos, ventaId, { valor: num(f, 'valor', 1), metodo: String(f.get('metodo') || 'efectivo'), fecha: texto(f, 'fecha') ?? undefined, nota: texto(f, 'nota') }); });
}
export async function confirmar(nid: string, ventaId: string) {
  await hacer(nid, `/venta/${ventaId}`, async (p) => { await sincronizarVenta(p.sb, nid, ventaId, true); });
}
export async function anular(nid: string, ventaId: string, f: FormData) {
  await hacer(nid, `/venta/${ventaId}`, async (p) => { await anularVenta(p.sb, nid, ventaId, texto(f, 'motivo') ?? '', await usuarioDe(p)); });
}

export async function guardarRegla(nid: string, f: FormData) {
  await hacer(nid, '?v=comisiones', async (p) => {
    const tipo = f.get('tipo') === 'fijo' ? 'fijo' as const : 'pct' as const, modo = String(f.get('liberacion'));
    const liberacion: Liberacion = modo === 'firma' ? { tipo: 'firma' } : modo === 'hitos' ? { tipo: 'hitos', hitos: leerHitos(String(f.get('hitos') || '')) } : { tipo: 'proporcional' };
    const fila = { proyecto_id: texto(f, 'proyecto_id'), aliado_id: texto(f, 'aliado_id'), tipo, valor: num(f, 'valor', 0, tipo === 'pct' ? 100 : 1e12), liberacion };
    // Una sola regla por combinación: la nueva reemplaza la anterior
    let q = p.sb.from('reglas_comision').delete().eq('negocio_id', nid);
    q = fila.proyecto_id ? q.eq('proyecto_id', fila.proyecto_id) : q.is('proyecto_id', null);
    q = fila.aliado_id ? q.eq('aliado_id', fila.aliado_id) : q.is('aliado_id', null);
    falla((await q).error, 'No se pudo reemplazar la regla');
    falla((await p.sb.from('reglas_comision').insert({ ...fila, negocio_id: nid })).error, 'No se pudo guardar la regla');
  });
}
export async function borrarRegla(nid: string, id: string) {
  await hacer(nid, '?v=comisiones', async (p) => { await p.sb.from('reglas_comision').delete().eq('id', id).eq('negocio_id', nid); });
}

export async function liquidar(nid: string, f: FormData) {
  await hacer(nid, '?v=liquidaciones', async (p) => {
    const hasta = texto(f, 'hasta') ?? hoyBogota();
    if (!esFecha(hasta) || hasta > hoyBogota()) throw new Error('El corte no puede ser una fecha futura');
    if (!(await generarLiquidaciones(p.sb, nid, hasta))) throw new Error('No hay comisiones nuevas hasta esa fecha, o ese corte ya se hizo. Lo nuevo entra en el siguiente');
  });
}
export async function pagarLiq(nid: string, id: string, f: FormData) {
  await hacer(nid, '?v=liquidaciones', async (p) => { await pagarLiquidacion(p.sb, nid, p.modulos, id, String(f.get('metodo') || 'transferencia')); });
}
export async function anularLiq(nid: string, id: string) {
  await hacer(nid, '?v=liquidaciones', async (p) => { await p.sb.from('liquidaciones_comision').update({ estado: 'anulada' }).eq('id', id).eq('negocio_id', nid).eq('estado', 'pendiente'); });
}

export async function guardarConfig(nid: string, f: FormData) {
  await hacer(nid, '?v=ajustes', async (p) => {
    const fila = { plantilla_id: texto(f, 'plantilla_id'), dias_separacion: Math.round(num(f, 'dias_separacion', 1, 90)), plantilla_cuota: texto(f, 'plantilla_cuota'), dias_antes: Math.round(num(f, 'dias_antes', 0, 15)), dias_mora: Math.round(num(f, 'dias_mora', 1, 30)),
      periodicidad: f.get('periodicidad') === 'quincenal' ? 'quincenal' : 'mensual', retencion_pct: num(f, 'retencion_pct', 0, 100), updated_at: new Date().toISOString() };
    const { data: ya } = await p.sb.from('lotes_config').select('negocio_id').eq('negocio_id', nid).maybeSingle();
    falla((ya ? await p.sb.from('lotes_config').update(fila).eq('negocio_id', nid) : await p.sb.from('lotes_config').insert({ ...fila, negocio_id: nid })).error, 'No se pudieron guardar los ajustes');
  });
}
/** Copia la promesa base a las plantillas de Contratos, para que el negocio (y su abogado) la edite allá. */
export async function copiarPromesa(nid: string) {
  await hacer(nid, '?v=ajustes', async (p) => {
    if (!p.modulos.has('contratos')) throw new Error('Activa el módulo Contratos y firma');
    const { data, error } = await p.sb.from('plantillas_contrato').insert({ negocio_id: nid, nombre: 'Promesa de compraventa de lote', cuerpo: PROMESA_BASE, clausulas: CLAUSULAS_PROMESA }).select('id').single();
    falla(error, 'No se pudo crear la plantilla');
    const { data: ya } = await p.sb.from('lotes_config').select('negocio_id').eq('negocio_id', nid).maybeSingle();
    falla((ya ? await p.sb.from('lotes_config').update({ plantilla_id: data!.id }).eq('negocio_id', nid) : await p.sb.from('lotes_config').insert({ negocio_id: nid, plantilla_id: data!.id })).error, 'No se pudo elegir la plantilla');
    return `/panel/${nid}/contratos`;
  });
}
