import { DEMO } from '@/lib/demo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { usuario } from '@/lib/supabase';
import { PLANES, type Plan } from '@/lib/planes';

const SECCIONES = [
  ['', 'Tablero'], ['conversaciones', 'CRM y chats'], ['conocimiento', 'Lo que sabe el agente'],
  ['formulario', 'Formulario'], ['whatsapp', 'WhatsApp'], ['integraciones', 'Integraciones'], ['embudo', 'Embudo'], ['campanas', 'Remarketing'], ['equipo', 'Equipo'], ['pagos', 'Mi plan'], ['pruebas', 'Pruebas'], ['soporte', 'Soporte'], ['ayuda', 'Ayuda'],
];

export default async function LayoutNegocio({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('id, nombre, plan, estado, agencia:agencias(nombre, logo_url, color_primario, color_secundario)').eq('id', id).maybeSingle();
  if (!n) notFound();
  const ag = n.agencia as unknown as { nombre: string; logo_url: string | null; color_primario: string; color_secundario: string } | null;
  // Marca blanca: el color de la agencia reemplaza el dorado
  const estilo = ag ? ({ '--oro': ag.color_primario, '--oro-claro': ag.color_secundario } as React.CSSProperties) : undefined;
  return (
    <div style={estilo} className="min-h-screen">
      {DEMO && <div className="bg-oro px-4 py-1.5 text-center text-xs text-black">Modo demo: así ve el panel el dueño del negocio. Nada se envía a WhatsApp ni a Meta. <Link prefetch={false} href="/demo/admin" className="underline">Ver como administrador de NBC</Link></div>}
      <header className="border-b border-borde">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-3">
          {ag?.logo_url ? <img src={ag.logo_url} alt={ag.nombre} className="h-8" /> : <span className="font-serif text-xl">{ag?.nombre ?? 'Panel'}</span>}
          <span className="text-suave">·</span><span>{n.nombre}</span><span className="chip">{PLANES[n.plan as Plan].nombre}</span>
          <form action="/salir" method="post" className="ml-auto"><button className="text-sm text-suave">Salir</button></form>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-5 pb-2 text-sm">
          {SECCIONES.map(([ruta, nombre]) => <Link key={ruta} href={`/panel/${id}/${ruta}`} className="whitespace-nowrap rounded-full px-3 py-1.5 text-suave hover:bg-tarjeta hover:text-texto">{nombre}</Link>)}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
