import { pesos } from '@/lib/planes';
import { saldo, type Clausula } from '@/lib/contratos';

type C = { numero: number; cuerpo: string; clausulas: unknown; valor: number | string; estado: string; firma_png: string | null; firmado_at: string | null; firmado_ip: string | null; cliente_nombre: string; cliente_documento: string | null };

/** El contrato como se imprime y se firma. */
export function DocumentoContrato({ negocio, c, abonos }: { negocio: string; c: C; abonos: { valor: number | string; fecha: string }[] }) {
  return (
    <article className="tarjeta bg-white p-8 text-[15px] leading-relaxed text-slate-900 print:border-0 print:shadow-none">
      <p className="text-right text-xs text-slate-500">{negocio} · Contrato {c.numero}</p>
      <div className="mt-4 whitespace-pre-line">{c.cuerpo}</div>
      {(c.clausulas as Clausula[]).map((k, i) => <p key={i} className="mt-3"><b>{i + 1}. {k.titulo}.</b> {k.texto}</p>)}
      <p className="mt-4 text-sm">Abonado: {pesos(abonos.reduce((s, a) => s + Number(a.valor), 0))} · Saldo: {pesos(saldo(Number(c.valor), abonos))}</p>
      <div className="mt-10 grid grid-cols-2 gap-8 text-sm">
        <div><div className="h-20 border-b border-slate-400" /><p className="mt-1">{negocio}</p></div>
        <div>{c.firma_png ? <img src={c.firma_png} alt="Firma del cliente" className="h-20 border-b border-slate-400 object-contain" /> : <div className="h-20 border-b border-slate-400" />}
          <p className="mt-1">{c.cliente_nombre}{c.cliente_documento ? ` · ${c.cliente_documento}` : ''}</p>
          {c.firmado_at && <p className="text-[11px] text-slate-500">Firmado digitalmente el {new Date(c.firmado_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}{c.firmado_ip ? ` desde ${c.firmado_ip}` : ''}</p>}</div>
      </div>
    </article>
  );
}
