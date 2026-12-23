import Link from 'next/link';
import type { ReactNode } from 'react';
import Logo from '@/components/Logo';
import type { TextoLegal as Texto } from '@/lib/legal';

/** **negrita** y [texto](enlace) */
const enLinea = (t: string): ReactNode[] => t.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((p, i) => {
  if (p.startsWith('**')) return <b key={i}>{p.slice(2, -2)}</b>;
  const e = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  return e ? <a key={i} href={e[2]} className="break-words underline">{e[1]}</a> : p;
});

function Bloque({ texto }: { texto: string }) {
  const lineas = texto.split('\n');
  if (texto.startsWith('## ')) return <h2 className="mt-10 text-2xl">{texto.slice(3)}</h2>;
  if (texto.startsWith('- ')) return <ul className="mt-3 list-disc space-y-2 pl-6">{lineas.map((l) => <li key={l}>{enLinea(l.slice(2))}</li>)}</ul>;
  if (/^\d+\. /.test(texto)) return <ol className="mt-3 list-decimal space-y-2 pl-6">{lineas.map((l) => <li key={l}>{enLinea(l.replace(/^\d+\. /, ''))}</li>)}</ol>;
  if (texto.startsWith('| ')) {
    const [cabeza, ...filas] = lineas.map((l) => l.slice(2, -2).split(' | '));
    return (
      <table className="mt-4 w-full text-left text-sm">
        <thead className="text-suave"><tr>{cabeza.map((c) => <th key={c} scope="col" className="py-2 pr-4">{c}</th>)}</tr></thead>
        <tbody>{filas.map((f) => <tr key={f[0]} className="border-t border-borde align-top">{f.map((c) => <td key={c} className="py-3 pr-4">{c}</td>)}</tr>)}</tbody>
      </table>
    );
  }
  return <p className="mt-3">{enLinea(texto)}</p>;
}

export default function TextoLegal({ titulo, vigencia, texto }: Texto) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 leading-relaxed">
      <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <Link href="/" className="mr-auto"><Logo /></Link>
        <Link href="/terminos" className="underline">Términos de uso</Link>
        <Link href="/privacidad" className="underline">Política de privacidad</Link>
      </nav>
      <h1 className="mt-10 text-4xl">{titulo}</h1>
      <p className="mt-3 text-suave">{vigencia}</p>
      {texto.trim().split(/\n\n+/).map((b, i) => <Bloque key={i} texto={b} />)}
    </main>
  );
}
