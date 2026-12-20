'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { BILLETES, METODOS, cobrar as calcular, totales } from '@/lib/pos';

export type ProductoPos = { id: string; nombre: string; precio: number; categoria: string | null; stock: number | null };
type Resultado = { ok: true; id: string; numero: number; total: number; cambio: number } | { ok: false; error: string };
type Cobrar = (d: { sedeId: string; items: { producto_id: string; cantidad: number }[]; descuento: { valor?: number; pct?: number }; pagos: { metodo: string; valor: number }[]; cliente_nombre: string; cliente_documento: string }) => Promise<Resultado>;

const $ = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

/** Caja del punto de venta: cuadros grandes para tocar, venta actual, cobro con devuelta y pagos mixtos. */
export default function Terminal({ negocioId, sedeId, productos, cobrar }: { negocioId: string; sedeId: string; productos: ProductoPos[]; cobrar: Cobrar }) {
  const [cat, setCat] = useState<string>('');
  const [buscar, setBuscar] = useState('');
  const [carro, setCarro] = useState<Record<string, number>>({});
  const [paso, setPaso] = useState<'vender' | 'cobrar'>('vender');
  const [desc, setDesc] = useState({ tipo: 'valor' as 'valor' | 'pct', n: 0 });
  const [pagos, setPagos] = useState<Record<string, number>>({});
  const [cliente, setCliente] = useState({ nombre: '', documento: '' });
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState<Resultado | null>(null);
  const router = useRouter();

  const cats = useMemo(() => [...new Set(productos.map((p) => p.categoria || 'Otros'))].sort(), [productos]);
  const visibles = productos.filter((p) => (!cat || (p.categoria || 'Otros') === cat) && (!buscar || p.nombre.toLowerCase().includes(buscar.toLowerCase())));
  const items = Object.entries(carro).filter(([, q]) => q > 0).map(([id, cantidad]) => { const p = productos.find((x) => x.id === id)!; return { producto_id: id, nombre: p.nombre, precio: p.precio, cantidad }; });
  const t = totales(items, desc.tipo === 'pct' ? { pct: desc.n } : { valor: desc.n });
  const lista = Object.entries(pagos).map(([metodo, valor]) => ({ metodo, valor }));
  let calculo: ReturnType<typeof calcular> | null = null, falta = '';
  try { calculo = calcular(t.total, lista); } catch (e) { falta = (e as Error).message; }
  // Billetes que puede entregar el cliente para lo que falta en efectivo: el valor exacto y los redondeos por billete
  const necesita = Math.max(0, t.total - lista.filter((p) => p.metodo !== 'efectivo').reduce((s, p) => s + p.valor, 0));
  const sugeridos = [...new Set([necesita, ...BILLETES.map((b) => Math.ceil(necesita / b) * b)])].filter((x) => x > 0).sort((a, b) => a - b).slice(0, 6);
  const poner = (id: string, d: number) => setCarro((c) => { const p = productos.find((x) => x.id === id); const n = Math.max(0, (c[id] ?? 0) + d); return { ...c, [id]: p?.stock != null ? Math.min(n, p.stock) : n }; });
  const limpiar = () => { setCarro({}); setPagos({}); setDesc({ tipo: 'valor', n: 0 }); setCliente({ nombre: '', documento: '' }); setPaso('vender'); };

  if (res?.ok) return (
    <div className="tarjeta mx-auto max-w-md p-8 text-center">
      <p className="chip">Venta V-{String(res.numero).padStart(6, '0')}</p>
      <p className="mt-3 text-4xl font-bold">{$(res.total)}</p>
      {res.cambio > 0 && <p className="mt-4 rounded-xl bg-primario-suave p-4 text-2xl text-primario-oscuro">Devuelta: <b>{$(res.cambio)}</b></p>}
      <div className="mt-6 flex justify-center gap-2">
        <Link href={`/panel/${negocioId}/pos/recibo/${res.id}`} className="boton boton-linea">Ver e imprimir recibo</Link>
        <button className="boton boton-primario" onClick={() => { setRes(null); limpiar(); }}>Nueva venta</button>
      </div>
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section className="space-y-3">
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar producto" className="campo text-lg" />
        <div className="flex flex-wrap gap-2">{['', ...cats].map((c) => <button key={c || 'todo'} onClick={() => setCat(c)} className={`rounded-xl px-4 py-2 text-sm font-semibold ${cat === c ? 'bg-primario text-white' : 'tarjeta'}`}>{c || 'Todo'}</button>)}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{visibles.map((p) => {
          const agotado = p.stock != null && p.stock <= (carro[p.id] ?? 0);
          return (
            <button key={p.id} disabled={agotado} onClick={() => poner(p.id, 1)} className={`tarjeta flex min-h-28 flex-col justify-between p-4 text-left transition active:scale-95 ${agotado ? 'opacity-40' : 'hover:border-primario'}`}>
              <span className="font-semibold leading-tight">{p.nombre}</span>
              <span className="mt-2 flex items-end justify-between gap-2"><span><span className="block text-lg font-bold text-primario-oscuro">{$(p.precio)}</span>{p.stock != null && <span className="block text-xs text-suave">{p.stock - (carro[p.id] ?? 0)} disponibles</span>}</span>{carro[p.id] ? <span className="chip">×{carro[p.id]}</span> : null}</span>
            </button>);
        })}
          {!visibles.length && <p className="col-span-full text-sm text-suave">No hay productos. Agrégalos en la pestaña Productos.</p>}</div>
      </section>

      <aside className="tarjeta flex flex-col p-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]">
        <h2 className="text-xl">Venta actual</h2>
        <ul className="mt-3 flex-1 space-y-2 overflow-y-auto">{items.map((i) => (
          <li key={i.producto_id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{i.nombre}<br /><span className="text-xs text-suave">{$(i.precio)} c/u</span></span>
            <button onClick={() => poner(i.producto_id, -1)} className="h-9 w-9 rounded-lg border border-borde text-lg">−</button>
            <span className="w-6 text-center font-semibold">{i.cantidad}</span>
            <button onClick={() => poner(i.producto_id, 1)} className="h-9 w-9 rounded-lg border border-borde text-lg">+</button>
            <span className="w-20 text-right font-medium">{$(i.precio * i.cantidad)}</span>
          </li>))}
          {!items.length && <li className="text-sm text-suave">Toca un producto para agregarlo.</li>}</ul>
        <div className="mt-3 space-y-1 border-t border-borde pt-3 text-sm">
          <div className="flex items-center gap-2"><span className="flex-1">Descuento</span>
            <select value={desc.tipo} onChange={(e) => setDesc({ ...desc, tipo: e.target.value as 'valor' | 'pct' })} className="campo w-16 px-1 py-1 text-xs"><option value="valor">$</option><option value="pct">%</option></select>
            <input type="number" min={0} value={desc.n || ''} onChange={(e) => setDesc({ ...desc, n: Number(e.target.value) })} className="campo w-24 py-1 text-right" /></div>
          {t.descuento > 0 && <p className="flex justify-between text-suave"><span>Subtotal</span><span>{$(t.subtotal)}</span></p>}
          <p className="flex justify-between text-2xl font-bold"><span>Total</span><span>{$(t.total)}</span></p>
        </div>

        {paso === 'vender' ? (
          <div className="mt-3 flex gap-2"><button disabled={!items.length} onClick={() => setPaso('cobrar')} className="boton boton-primario flex-1 py-4 text-lg disabled:opacity-40">Cobrar</button>
            {items.length > 0 && <button onClick={limpiar} className="boton boton-linea">Vaciar</button>}</div>
        ) : (
          <div className="mt-3 space-y-2">
            <p className="etiqueta">¿Cómo paga? (puedes combinar medios)</p>
            {Object.entries(METODOS).map(([k, n]) => (
              <div key={k} className="flex items-center gap-2 text-sm">
                <button onClick={() => setPagos((p) => ({ ...p, [k]: (p[k] ?? 0) || Math.max(0, t.total - Object.entries(p).filter(([m]) => m !== k).reduce((s, [, v]) => s + v, 0)) }))} className={`flex-1 rounded-lg border px-3 py-2 text-left ${pagos[k] ? 'border-primario bg-primario-suave' : 'border-borde'}`}>{n}</button>
                <input type="number" min={0} value={pagos[k] || ''} onChange={(e) => setPagos((p) => ({ ...p, [k]: Number(e.target.value) }))} className="campo w-28 py-2 text-right" />
              </div>))}
            {pagos.efectivo !== undefined && <div className="flex flex-wrap gap-1">{sugeridos.map((b) => <button key={b} onClick={() => setPagos((p) => ({ ...p, efectivo: b }))} className="rounded-lg border border-borde px-2 py-1 text-xs">{b === necesita ? 'Exacto' : $(b)}</button>)}</div>}
            {calculo && calculo.cambio > 0 && <p className="rounded-lg bg-primario-suave p-3 text-center text-xl text-primario-oscuro">Devuelta: <b>{$(calculo.cambio)}</b></p>}
            {falta && lista.some((p) => p.valor > 0) && <p className="text-sm text-red-700">{falta}</p>}
            <details className="text-sm"><summary className="cursor-pointer text-suave">Datos del cliente (opcional)</summary>
              <input value={cliente.nombre} onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })} placeholder="Nombre" className="campo mt-2" />
              <input value={cliente.documento} onChange={(e) => setCliente({ ...cliente, documento: e.target.value })} placeholder="Cédula o NIT" className="campo mt-2" /></details>
            <div className="flex gap-2">
              <button disabled={!calculo || enviando} onClick={async () => {
                setEnviando(true);
                const r = await cobrar({ sedeId, items: items.map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad })), descuento: desc.tipo === 'pct' ? { pct: desc.n } : { valor: desc.n }, pagos: lista, cliente_nombre: cliente.nombre, cliente_documento: cliente.documento })
                  .catch(() => ({ ok: false as const, error: 'Sin conexión. Intenta de nuevo' }));
                setRes(r); setEnviando(false);
                if (r.ok) router.refresh();
              }} className="boton boton-primario flex-1 py-4 text-lg disabled:opacity-40">{enviando ? 'Guardando…' : 'Terminar venta'}</button>
              <button onClick={() => setPaso('vender')} className="boton boton-linea">Volver</button>
            </div>
            {res && !res.ok && <p className="text-sm text-red-700">{res.error}</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
