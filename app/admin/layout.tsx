import { DEMO } from '@/lib/demo';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/supabase';
import Menu, { type ItemMenu } from '@/components/Menu';
import BarraSuperior from '@/components/BarraSuperior';

const SECCIONES: ItemMenu[] = [
  { ruta: '', nombre: 'Clientes', icono: 'clientes', grupo: 'Negocios' },
  { ruta: 'nuevo', nombre: 'Cliente nuevo', icono: 'nuevo', grupo: 'Negocios' },
  { ruta: 'modulos', nombre: 'Módulos', icono: 'modulos', grupo: 'Negocios' },
  { ruta: 'soporte', nombre: 'Soporte', icono: 'soporte', grupo: 'Negocios' },
  { ruta: 'instrucciones', nombre: 'Neuroventas', icono: 'neuro', grupo: 'Agente' },
  { ruta: 'plantillas', nombre: 'Plantillas por sector', icono: 'plantillas', grupo: 'Agente' },
  { ruta: 'ayuda', nombre: 'Videos de ayuda', icono: 'videos', grupo: 'Agente' },
  { ruta: 'finanzas', nombre: 'Finanzas', icono: 'finanzas', grupo: 'Alianza' },
  { ruta: 'marca', nombre: 'Marca blanca', icono: 'marca', grupo: 'Alianza' },
];

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const s = await sesion();
  if (!s?.esAdmin) redirect('/panel');
  return (
    <div className="min-h-screen">
      <Menu base="/admin" items={SECCIONES} marca="Neuro Business Center" />
      <div className="lg:pl-64">
        {DEMO && <div className="bg-primario-suave px-4 py-1.5 text-center text-xs text-primario-oscuro">Modo demo: administración de NBC (solo la ve NBC). <Link prefetch={false} href="/demo/cliente" className="font-semibold underline">Ver como cliente</Link></div>}
        <BarraSuperior titulo="Administración" subtitulo="Solo para el equipo de NBC" iniciales="NBC" />
        <main className="px-5 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
