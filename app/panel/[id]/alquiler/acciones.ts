'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { conModulo, siguienteNumero } from '@/lib/api';
import { bloqueo, clausulasAlquiler, CONTRATO_ALQUILER, cuentas, type Pago } from '@/lib/alquiler';
import { configAlquiler, registrarPagoAlquiler, retenerGarantia } from '@/lib/alquiler-servidor';
import { historial, llenar, type Clausula } from '@/lib/contratos';
import { disponibles, mover, reservasVigentes, type Existencia } from '@/lib/inventario';
import { esFecha, hoyBogota, sumarDias } from '@/lib/lotes';
import { pesos } from '@/lib/planes';
import { celular } from '@/lib/qr';

type P = NonNullable<Awaited<ReturnType<typeof conModulo>>>;
const texto = (f: FormData, k: string, max = 200) => String(f.get(k) || '').trim().slice(0, max) || null;
const num = (f: FormData, k: string, max = 1e12) => { const n = Number(f.get(k) || 0); if (!Number.isFinite(n) || n < 0 || n > max) throw new Error('Revisa los números del formulario'); return n; };
const falla = (error: { message: string } | null, que: string) => { if (error) { console.error('[alquiler]', que, error); throw new Error(error.message.includes('SIN_CUPO') ? 'Uno de los artículos ya está apartado en esas fechas' : que); } };

const lineaFechas = (evento: string, entrega: string, devolucion: string) => `Fecha del evento: ${evento}. Entrega: ${entrega}. Devolución: ${devolucion}.`;

/** Corre la acción y vuelve a la página, con el error a la vista si algo no salió. */
async function hacer(negocioId: string, volver: string, fn: (p: P) => Promise<string | void>) {
  const p = await conModulo(negocioId, 'alquiler');
  if (!p) return;
  const base = `/panel/${negocioId}/alquiler`;
  let destino = `${base}${volver}`;
  try {
    if (!p.modulos.has('inventario')) throw new Error('Activa el módulo Inventario para usar Alquiler');
    destino = (await fn(p)) ?? destino;
  } catch (e) { destino += `${volver.includes('?') ? '&' : '?'}error=${encodeURIComponent((e as Error).message)}`; }
  revalidatePath(`/panel/${negocioId}`, 'layout');
  redirect(destino);
}

type Alquiler = { id: string; numero: number; sede_id: string; contrato_id: string | null; cliente_nombre: string; valor: number; garantia: number; multa: number; dano: number; estado: string; fecha_evento: string; entrega: string; devolucion: string };
async function leer(p: P, nid: string, aid: string) {
  const [{ data: a }, { data: pagos }] = await Promise.all([
    p.sb.from('alquileres').select('id, numero, sede_id, contrato_id, cliente_nombre, valor, garantia, multa, dano, estado, fecha_evento, entrega, devolucion').eq('id', aid).eq('negocio_id', nid).maybeSingle(),
    p.sb.from('alquiler_pagos').select('tipo, valor').eq('alquiler_id', aid),
  ]);
  if (!a) throw new Error('No encontramos ese alquiler');
  return { a: a as Alquiler, pagos: (pagos ?? []) as Pago[] };
}
/** Cambia el alquiler solo si sigue en el estado esperado: dos personas no pueden entregarlo o recibirlo a la vez. */
async function pasar(p: P, aid: string, de: string, cambios: Record<string, unknown>) {
  const { data, error } = await p.sb.from('alquileres').update(cambios).eq('id', aid).eq('estado', de).select('id');
  falla(error, 'No se pudo guardar el cambio');
  if (!data?.length) throw new Error('Alguien más ya cambió este alquiler. Revisa cómo quedó.');
}

export async function crearAlquiler(nid: string, volver: string, f: FormData) {
  await hacer(nid, volver, async (p) => {
    const ids = [...new Set(f.getAll('producto_id').map(String))].slice(0, 30);
    const cliente = texto(f, 'cliente_nombre'), evento = String(f.get('fecha_evento')), entrega = String(f.get('entrega')), devolucion = String(f.get('devolucion')), sede = texto(f, 'sede_id');
    if (!cliente) throw new Error('Escribe el nombre del cliente');
    if (!ids.length) throw new Error('Elige al menos un artículo');
    if (![evento, entrega, devolucion].every(esFecha) || devolucion < entrega) throw new Error('Revisa las fechas');
    if (entrega < hoyBogota()) throw new Error('La fecha de entrega ya pasó');
    const c = await configAlquiler(p.sb, nid), b = bloqueo(entrega, devolucion, c);
    const [{ data: s }, { data: prods }, { data: ex }, res] = await Promise.all([
      p.sb.from('sedes').select('id').eq('id', sede).eq('negocio_id', nid).maybeSingle(),
      p.sb.from('productos').select('id, nombre, sku, talla, color, precio').eq('negocio_id', nid).eq('activo', true).eq('modo', 'alquiler').in('id', ids),
      p.sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', nid).in('producto_id', ids),
      reservasVigentes(p.sb, nid, b.desde, ids),
    ]);
    if (!s) throw new Error('Elige la sede');
    if ((prods ?? []).length !== ids.length) throw new Error('Uno de los artículos ya no está en alquiler');
    const items = (prods ?? []).map((x) => ({ ...x, cantidad: Math.max(1, Math.round(num(f, `cantidad_${x.id}`, 1000))), precio: f.get(`precio_${x.id}`) ? num(f, `precio_${x.id}`) : Number(x.precio) }));
    for (const i of items) if (disponibles(i.id, s.id, (ex ?? []) as Existencia[], res, b.desde, b.hasta) < i.cantidad) throw new Error(`${i.nombre} ya no está libre en esas fechas`);
    const arreglos = texto(f, 'arreglos', 1000), valor = items.reduce((t, i) => t + i.precio * i.cantidad, 0) + num(f, 'valor_arreglos');
    const garantia = num(f, 'garantia'), tel = texto(f, 'cliente_telefono', 30), wa = tel ? celular(tel) : null;
    const { data: k } = wa ? await p.sb.from('contactos').select('id').eq('negocio_id', nid).eq('wa_id', wa).limit(1).maybeSingle() : { data: null };
    const datos = { cliente_nombre: cliente, cliente_documento: texto(f, 'cliente_documento', 30), cliente_telefono: tel, cliente_correo: texto(f, 'cliente_correo') };
    const { data: a, error } = await p.sb.from('alquileres').insert({ ...datos, negocio_id: nid, numero: await siguienteNumero(p.sb, 'alquileres', nid), sede_id: s.id, contacto_id: k?.id ?? null, ocasion: texto(f, 'ocasion'), fecha_evento: evento, entrega, devolucion, valor, garantia,
      medidas: texto(f, 'medidas', 1000), arreglos, arreglos_estado: arreglos ? 'pendiente' : 'ninguno', nota: texto(f, 'nota', 1000), estado: 'reservado', multa: 0, dano: 0, contrato_id: null, user_id: (await p.sb.auth.getUser()).data.user?.id ?? null }).select('id, numero').single();
    falla(error, 'No se pudo crear el alquiler. Intenta otra vez.');
    const { error: e2 } = await p.sb.from('reservas_articulo').insert(items.map((i) => ({ negocio_id: nid, producto_id: i.id, sede_id: s.id, contacto_id: k?.id ?? null, cliente, desde: b.desde, hasta: b.hasta, cantidad: i.cantidad, precio: i.precio, estado: 'reservado', alquiler_id: a!.id })));
    if (e2) { await p.sb.from('alquileres').delete().eq('id', a!.id); falla(e2, 'No se pudieron apartar los artículos'); }
    // Con Contratos y firma, el contrato queda listo para que el cliente lo firme en su celular
    if (p.modulos.has('contratos')) {
      const { data: pl } = c.plantilla_id ? await p.sb.from('plantillas_contrato').select('id, cuerpo, clausulas').eq('id', c.plantilla_id).eq('negocio_id', nid).maybeSingle() : { data: null };
      const numero = await siguienteNumero(p.sb, 'contratos', nid);
      const detalle = [...items.map((i) => `• ${i.cantidad > 1 ? `${i.cantidad} × ` : ''}${i.nombre}${i.sku ? ` (${i.sku})` : ''}${i.talla ? `, talla ${i.talla}` : ''}${i.color ? `, ${i.color}` : ''}: ${pesos(i.precio * i.cantidad)}`), ...(arreglos ? [`• Arreglos: ${arreglos}`] : []),
        lineaFechas(evento, entrega, devolucion), ...(garantia ? [`Depósito en garantía: ${pesos(garantia)}.`] : [])].join('\n');
      const cuerpo = llenar(pl?.cuerpo ?? CONTRATO_ALQUILER, { negocio: p.negocio.nombre, cliente, documento: datos.cliente_documento ?? '', telefono: tel ?? '', correo: datos.cliente_correo ?? '', detalle, valor: pesos(valor), fecha: new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long' }), numero: String(numero) });
      const { data: ct } = await p.sb.from('contratos').insert({ ...datos, negocio_id: nid, numero, sede_id: s.id, contacto_id: k?.id ?? null, plantilla_id: pl?.id ?? null, detalle, valor, cuerpo, clausulas: (pl?.clausulas as Clausula[] | undefined) ?? clausulasAlquiler(c.multa_dia, pesos), estado: 'enviado' }).select('id').single();
      if (ct) { await p.sb.from('alquileres').update({ contrato_id: ct.id }).eq('id', a!.id); await historial(p.sb, nid, ct.id, 'Creado', `Alquiler ${a!.numero}`); }
    }
    return `/panel/${nid}/alquiler/${a!.id}`;
  });
}

export async function pagar(nid: string, aid: string, tipo: Pago['tipo'], f: FormData) {
  await hacer(nid, `/${aid}`, (p) => registrarPagoAlquiler(p.sb, nid, p.modulos, aid, { tipo, valor: num(f, 'valor'), metodo: String(f.get('metodo')), nota: texto(f, 'nota') }));
}

export async function entregar(nid: string, aid: string, f: FormData) {
  await hacer(nid, `/${aid}`, async (p) => {
    const { a, pagos } = await leer(p, nid, aid), k = cuentas(a, pagos), firma = String(f.get('firma') || '');
    const recibe = texto(f, 'recibe_nombre');
    if (!recibe) throw new Error('Escribe quién recibe');
    if (firma && (!firma.startsWith('data:image/png;base64,') || firma.length > 400_000)) throw new Error('La firma no se pudo leer. Borra y firma otra vez.');
    if ((k.saldo > 0 || k.faltaGarantia > 0) && f.get('con_saldo') !== 'on') throw new Error('Falta dinero por recibir. Regístralo o marca que entregas así.');
    await pasar(p, aid, 'reservado', { estado: 'entregado', entregado_at: new Date().toISOString(), recibe_nombre: recibe, recibe_documento: texto(f, 'recibe_documento', 30), entrega_nota: texto(f, 'entrega_nota', 1000), entrega_firma: firma || null });
    falla((await p.sb.from('reservas_articulo').update({ estado: 'entregado' }).eq('alquiler_id', aid).eq('estado', 'reservado')).error, 'Quedó entregado, pero no se actualizó la agenda de los artículos');
  });
}

export async function recibir(nid: string, aid: string, f: FormData) {
  await hacer(nid, `/${aid}`, async (p) => {
    const { a, pagos } = await leer(p, nid, aid), c = await configAlquiler(p.sb, nid), hoy = hoyBogota();
    const multa = num(f, 'multa'), dano = num(f, 'dano');
    await pasar(p, aid, 'entregado', { estado: 'devuelto', devuelto_el: hoy, devolucion_nota: texto(f, 'devolucion_nota', 1000), multa, dano });
    await retenerGarantia(p.sb, nid, p.modulos, a, cuentas({ ...a, multa, dano, estado: 'devuelto' }, pagos).retenida);
    const { data: rs } = await p.sb.from('reservas_articulo').select('id, producto_id, sede_id, cantidad, desde').eq('alquiler_id', aid).eq('estado', 'entregado');
    const danados = new Set(f.getAll('reparar').map(String));
    for (const r of rs ?? []) {
      // Dañado: sale de circulación hasta que vuelva de mantenimiento. Los demás pasan a lavandería.
      const aLavar = !danados.has(r.id) && c.dias_lavanderia > 0, hasta = aLavar ? sumarDias(hoy, c.dias_lavanderia) : hoy;
      falla((await p.sb.from('reservas_articulo').update({ estado: aLavar ? 'lavanderia' : 'devuelto', desde: r.desde < hasta ? r.desde : hasta, hasta }).eq('id', r.id)).error, 'Se recibió, pero no se actualizó la agenda de un artículo');
      if (danados.has(r.id)) await mover(p.sb, nid, { producto_id: r.producto_id, sede_id: r.sede_id, tipo: 'a_mantenimiento', cantidad: Number(r.cantidad), nota: `Dañado en el alquiler ${a.numero}`, origen: 'alquiler' });
    }
  });
}

/** Un artículo terminó lavandería y se puede volver a ofrecer. */
export async function lavado(nid: string, volver: string, reservaId: string) {
  await hacer(nid, volver, async (p) => { falla((await p.sb.from('reservas_articulo').update({ estado: 'devuelto' }).eq('id', reservaId).eq('negocio_id', nid).eq('estado', 'lavanderia')).error, 'No se pudo guardar'); });
}

export async function arreglosListos(nid: string, volver: string, aid: string) {
  await hacer(nid, volver, async (p) => { falla((await p.sb.from('alquileres').update({ arreglos_estado: 'listo' }).eq('id', aid).eq('negocio_id', nid).eq('arreglos_estado', 'pendiente')).error, 'No se pudo guardar'); });
}

export async function cambiarFechas(nid: string, aid: string, f: FormData) {
  await hacer(nid, `/${aid}`, async (p) => {
    const { a } = await leer(p, nid, aid), evento = String(f.get('fecha_evento')), entrega = String(f.get('entrega')), devolucion = String(f.get('devolucion'));
    if (a.estado !== 'reservado') throw new Error('Las fechas solo se cambian antes de la entrega');
    if (![evento, entrega, devolucion].every(esFecha) || devolucion < entrega || entrega < hoyBogota()) throw new Error('Revisa las fechas');
    const b = bloqueo(entrega, devolucion, await configAlquiler(p.sb, nid));
    const [{ data: rs }, { data: ex }] = await Promise.all([
      p.sb.from('reservas_articulo').select('id, producto_id, sede_id, cantidad, desde, hasta').eq('alquiler_id', aid).eq('estado', 'reservado'),
      p.sb.from('existencias').select('producto_id, sede_id, cantidad, en_mantenimiento').eq('negocio_id', nid),
    ]);
    const ids = (rs ?? []).map((r) => r.producto_id);
    // Se descuenta lo que este mismo alquiler ya tenía apartado
    const res = (await reservasVigentes(p.sb, nid, b.desde, ids)).slice();
    for (const r of rs ?? []) { const i = res.findIndex((x) => x.producto_id === r.producto_id && x.sede_id === r.sede_id && x.desde === r.desde && x.hasta === r.hasta && Number(x.cantidad) === Number(r.cantidad) && x.estado === 'reservado'); if (i >= 0) res.splice(i, 1); }
    for (const r of rs ?? []) if (disponibles(r.producto_id, r.sede_id, (ex ?? []) as Existencia[], res, b.desde, b.hasta) < Number(r.cantidad)) throw new Error('Un artículo ya está apartado en las fechas nuevas');
    falla((await p.sb.from('reservas_articulo').update(b).eq('alquiler_id', aid).eq('estado', 'reservado')).error, 'No se pudieron cambiar las fechas');
    falla((await p.sb.from('alquileres').update({ fecha_evento: evento, entrega, devolucion }).eq('id', aid)).error, 'No se pudieron cambiar las fechas');
    if (a.contrato_id && p.modulos.has('contratos')) {
      // Sin firmar, el contrato toma las fechas nuevas. Firmado no se toca: el cambio queda en su historial.
      const { data: ct } = await p.sb.from('contratos').select('cuerpo, detalle, estado').eq('id', a.contrato_id).maybeSingle();
      const antes = lineaFechas(a.fecha_evento, a.entrega, a.devolucion), ahora = lineaFechas(evento, entrega, devolucion);
      if (ct && ct.estado !== 'firmado') await p.sb.from('contratos').update({ cuerpo: ct.cuerpo.replace(antes, ahora), detalle: ct.detalle?.replace(antes, ahora) ?? null }).eq('id', a.contrato_id);
      await historial(p.sb, nid, a.contrato_id, 'Cambio de fechas', ahora);
    }
  });
}

export async function cancelar(nid: string, aid: string, f: FormData) {
  await hacer(nid, `/${aid}`, async (p) => {
    const motivo = texto(f, 'motivo');
    if (!motivo) throw new Error('Escribe por qué se cancela');
    const { a } = await leer(p, nid, aid);
    await pasar(p, aid, 'reservado', { estado: 'cancelado', motivo_cancelacion: motivo });
    falla((await p.sb.from('reservas_articulo').update({ estado: 'cancelado' }).eq('alquiler_id', aid)).error, 'Se canceló, pero los artículos siguen apartados');
    if (a.contrato_id && p.modulos.has('contratos')) { await p.sb.from('contratos').update({ estado: 'anulado' }).eq('id', a.contrato_id); await historial(p.sb, nid, a.contrato_id, 'Anulado', motivo); }
  });
}

/** Deja la factura en borrador con lo alquilado. La garantía no se factura: no es un ingreso. */
export async function facturar(nid: string, aid: string) {
  await hacer(nid, `/${aid}`, async (p) => {
    if (!p.modulos.has('facturacion')) throw new Error('Activa el módulo Facturación electrónica');
    const { data: a } = await p.sb.from('alquileres').select('*').eq('id', aid).eq('negocio_id', nid).maybeSingle();
    if (!a || a.estado === 'cancelado') throw new Error('Este alquiler no se puede facturar');
    if (!a.cliente_documento) throw new Error('Falta el documento del cliente');
    const { data: ya } = await p.sb.from('documentos_electronicos').select('id').eq('alquiler_id', aid).eq('tipo', 'factura').limit(1).maybeSingle();
    if (ya) throw new Error('Este alquiler ya tiene factura');
    const { data: rs } = await p.sb.from('reservas_articulo').select('cantidad, precio, producto:productos(nombre, sku)').eq('alquiler_id', aid).neq('estado', 'cancelado');
    const items = (rs ?? []).map((r) => { const pr = r.producto as unknown as { nombre: string; sku: string | null } | null; return { codigo: pr?.sku ?? 'ALQ', descripcion: `Alquiler ${pr?.nombre ?? ''}`.trim(), cantidad: Number(r.cantidad), precio: Number(r.precio), iva: false }; });
    const otros = Number(a.valor) - items.reduce((s, i) => s + i.cantidad * i.precio, 0);
    if (otros > 0) items.push({ codigo: 'ARR', descripcion: 'Arreglos', cantidad: 1, precio: otros, iva: false });
    falla((await p.sb.from('documentos_electronicos').insert({ negocio_id: nid, tipo: 'factura', estado: 'borrador', alquiler_id: aid, contrato_id: a.contrato_id, tercero_nombre: a.cliente_nombre, tercero_documento: String(a.cliente_documento).replace(/\D/g, ''), tercero_tipo: 'cedula', tercero_correo: a.cliente_correo, items, total: Number(a.valor) })).error, 'No se pudo crear la factura');
    return `/panel/${nid}/facturacion`;
  });
}

export async function guardarAjustes(nid: string, f: FormData) {
  await hacer(nid, '?v=ajustes', async (p) => {
    const plantilla = texto(f, 'plantilla_id');
    const fila = { dias_antes: Math.round(num(f, 'dias_antes', 30)), dias_lavanderia: Math.round(num(f, 'dias_lavanderia', 30)), multa_dia: num(f, 'multa_dia'), garantia: num(f, 'garantia'), plantilla_id: plantilla, updated_at: new Date().toISOString() };
    const { data: ya } = await p.sb.from('alquiler_config').select('negocio_id').eq('negocio_id', nid).maybeSingle();
    falla((ya ? await p.sb.from('alquiler_config').update(fila).eq('negocio_id', nid) : await p.sb.from('alquiler_config').insert({ ...fila, negocio_id: nid })).error, 'No se pudieron guardar los ajustes');
  });
}
