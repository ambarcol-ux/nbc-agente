import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { conModulo } from '@/lib/api';
import { guardia } from '@/lib/guardia';
import { normalizar } from '@/lib/aliados';
import { pesos } from '@/lib/planes';
import SinModulo from '@/components/SinModulo';

const ruta = (id: string) => `/panel/${id}/aliados`;

async function guardarAliado(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'aliados');
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || '').trim(), telefono: String(f.get('telefono') || '') || null, correo: String(f.get('correo') || '') || null, codigo: normalizar(String(f.get('codigo') || '')).slice(0, 20),
    descuento_pct: Math.min(100, Number(f.get('descuento_pct')) || 0), comision_pct: Math.min(100, Number(f.get('comision_pct')) || 0), activo: f.get('activo') !== 'off' };
  if (!fila.nombre || !fila.codigo) return;
  if (id) await p.sb.from('aliados').update(fila).eq('id', id).eq('negocio_id', negocioId); else await p.sb.from('aliados').insert({ ...fila, negocio_id: negocioId });
  revalidatePath(ruta(negocioId));
}

async function pagarComision(negocioId: string, aliadoId: string) {
  'use server';
  const p = await conModulo(negocioId, 'aliados');
  if (!p) return;
  await p.sb.from('referidos_aliado').update({ estado: 'comision_pagada' }).eq('negocio_id', negocioId).eq('aliado_id', aliadoId).eq('estado', 'compro');
  revalidatePath(ruta(negocioId));
}

async function referidoManual(negocioId: string, f: FormData) {
  'use server';
  const p = await conModulo(negocioId, 'aliados');
  if (!p) return;
  const { data: a } = await p.sb.from('aliados').select('id, comision_pct').eq('id', String(f.get('aliado_id'))).eq('negocio_id', negocioId).single();
  const valor = Number(f.get('valor')) || 0;
  if (!a) return;
  await p.sb.from('referidos_aliado').insert({ negocio_id: negocioId, aliado_id: a.id, cliente: String(f.get('cliente') || ''), valor_venta: valor, comision: Math.round(valor * Number(a.comision_pct) / 100), estado: valor > 0 ? 'compro' : 'referido' });
  revalidatePath(ruta(negocioId));
}

// Portal de aliados, códigos de descuento, clientes referidos y comisiones
export default async function Aliados({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, activo, modulos } = await guardia(id, 'aliados');
  if (!activo) return <SinModulo negocioId={id} modulo="aliados" />;
  const [{ data: aliados }, { data: refs }] = await Promise.all([
    sb.from('aliados').select('*').eq('negocio_id', id).order('nombre'),
    sb.from('referidos_aliado').select('*').eq('negocio_id', id).order('created_at', { ascending: false }),
  ]);
  const de = (aid: string) => (refs ?? []).filter((r) => r.aliado_id === aid);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Aliados y referidos</h1>
      <p className="max-w-3xl text-sm text-suave">Cada aliado tiene un código. Cuando un cliente lo escribe en el chat, la IA le aplica el descuento y el cliente queda como referido del aliado. Al cerrar la venta se calcula la comisión.</p>
      {modulos.has('lotes') && <p className="tarjeta p-3 text-sm">Las comisiones por venta de lotes se llevan en <Link href={`/panel/${id}/lotes?v=comisiones`} className="underline">Lotes y comisiones</Link>. Aquí creas a los vendedores y su porcentaje.</p>}
      <section className="tarjeta overflow-x-auto p-5">
        <table className="w-full min-w-[760px] text-sm"><thead className="text-left text-suave"><tr><th className="py-2">Aliado</th><th>Código</th><th>Descuento</th><th>Referidos</th><th>Compraron</th><th>Ventas</th><th>Comisión por pagar</th><th /></tr></thead>
          <tbody>{(aliados ?? []).map((a) => { const r = de(a.id), compro = r.filter((x) => x.estado !== 'referido'), pend = r.filter((x) => x.estado === 'compro').reduce((s, x) => s + Number(x.comision), 0); return (
            <tr key={a.id} className={`border-t border-borde ${a.activo ? '' : 'opacity-50'}`}><td className="py-2 font-medium">{a.nombre}<p className="text-xs text-suave">{a.telefono}</p></td><td><code>{a.codigo}</code></td><td>{a.descuento_pct} %</td><td>{r.length}</td><td>{compro.length}</td>
              <td>{pesos(compro.reduce((s, x) => s + Number(x.valor_venta), 0))}</td><td>{pesos(pend)} <span className="text-xs text-suave">({a.comision_pct} %)</span></td>
              <td className="space-x-2 text-xs">{pend > 0 && <form action={pagarComision.bind(null, id, a.id)} className="inline"><button className="underline">Marcar pagada</button></form>}<Link href={`/aliado/${a.token_portal}`} target="_blank" className="underline">Portal</Link></td></tr>); })}</tbody></table>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-xl">Aliados</h2>
          {[...(aliados ?? []), null].map((a) => (
            <form key={a?.id ?? 'nuevo'} action={guardarAliado.bind(null, id)} className="grid gap-2 rounded-xl border border-borde p-3 sm:grid-cols-3">
              <input type="hidden" name="id" value={a?.id ?? ''} />
              <input name="nombre" defaultValue={a?.nombre} placeholder={a ? '' : 'Aliado nuevo'} required className="campo sm:col-span-2" /><input name="codigo" defaultValue={a?.codigo} placeholder="CODIGO" required className="campo uppercase" />
              <input name="telefono" defaultValue={a?.telefono ?? ''} placeholder="Celular" className="campo" /><input name="correo" defaultValue={a?.correo ?? ''} placeholder="Correo" className="campo sm:col-span-2" />
              <label className="text-xs">Descuento al cliente (%)<input name="descuento_pct" type="number" min={0} max={100} defaultValue={a?.descuento_pct ?? 10} className="campo" /></label>
              <label className="text-xs">Comisión del aliado (%)<input name="comision_pct" type="number" min={0} max={100} defaultValue={a?.comision_pct ?? 10} className="campo" /></label>
              <label className="text-xs">Estado<select name="activo" defaultValue={a?.activo === false ? 'off' : 'on'} className="campo"><option value="on">Activo</option><option value="off">Inactivo</option></select></label>
              <button className="boton boton-linea text-xs">{a ? 'Guardar' : 'Agregar'}</button>
            </form>))}
        </section>
        <section className="tarjeta p-5">
          <h2 className="text-xl">Referidos</h2>
          <form action={referidoManual.bind(null, id)} className="mt-2 grid gap-2 sm:grid-cols-4">
            <select name="aliado_id" className="campo">{(aliados ?? []).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select>
            <input name="cliente" required placeholder="Cliente" className="campo" /><input name="valor" type="number" min={0} placeholder="Venta" className="campo" /><button className="boton boton-linea text-xs">Registrar a mano</button>
          </form>
          <ul className="mt-3 space-y-1 text-sm">{(refs ?? []).slice(0, 40).map((r) => <li key={r.id}>{r.cliente ?? 'Cliente del chat'} · {(aliados ?? []).find((a) => a.id === r.aliado_id)?.nombre} · <span className="chip">{r.estado === 'referido' ? 'aún no compra' : r.estado === 'compro' ? `compró ${pesos(Number(r.valor_venta))}` : 'comisión pagada'}</span>{Number(r.comision) > 0 && <span className="text-xs text-suave"> · comisión {pesos(Number(r.comision))}</span>}</li>)}</ul>
        </section>
      </div>
    </div>
  );
}
