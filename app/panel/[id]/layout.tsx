import { MARCA, estiloMarca, marcaDeAgencia } from '@/lib/marca';
import { DEMO } from '@/lib/demo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { usuario } from '@/lib/supabase';
import { PLANES, conMensajes, type Plan } from '@/lib/planes';
import Menu, { type ItemMenu } from '@/components/Menu';
import BarraSuperior from '@/components/BarraSuperior';
import { MODULOS, type InfoModulo, type Modulo } from '@/lib/modulos';
import { modulosNegocio } from '@/lib/api';

// Módulos agregados después (lotes, punto de venta y asistencia); el menú los ordena por grupo
const NUEVOS: Modulo[] = ['lotes', 'pos', 'asistencia'];
const ANTES: ItemMenu[] = [
  { ruta: '', nombre: 'Tablero', icono: 'tablero', grupo: 'Ventas' },
  { ruta: 'conversaciones', nombre: 'CRM y chats', icono: 'chats', grupo: 'Ventas' },
  { ruta: 'comentarios', nombre: 'Comentarios de Instagram', icono: 'comentarios', grupo: 'Ventas' },
  { ruta: 'embudo', nombre: 'Embudo', icono: 'embudo', grupo: 'Ventas' },
];
// Módulos en el orden del menú (solo aparecen los activos)
const DE_MODULOS: Modulo[] = ['remarketing', 'cobranza', 'pauta', 'catalogos', 'inventario', 'alquiler', 'agenda', 'contratos', 'produccion', 'caja', 'facturacion', 'personas', 'proveedores', 'gerencial', 'marketing', 'aliados'];
const DESPUES: ItemMenu[] = [
  { ruta: 'ia', nombre: 'Inteligencia artificial', icono: 'neuro', grupo: 'Agente' },
  { ruta: 'conocimiento', nombre: 'Lo que sabe el agente', icono: 'saber', grupo: 'Agente' },
  { ruta: 'formulario', nombre: 'Formulario', icono: 'formulario', grupo: 'Agente' },
  { ruta: 'pruebas', nombre: 'Pruebas', icono: 'pruebas', grupo: 'Agente' },
  { ruta: 'whatsapp', nombre: 'WhatsApp', icono: 'whatsapp', grupo: 'Conexiones' },
  { ruta: 'plantillas', nombre: 'Plantillas de WhatsApp', icono: 'plantillas', grupo: 'Conexiones' },
  { ruta: 'integraciones', nombre: 'Integraciones', icono: 'integraciones', grupo: 'Conexiones' },
  { ruta: 'modulos', nombre: 'Módulos', icono: 'modulos', grupo: 'Cuenta' },
  { ruta: 'sedes', nombre: 'Sedes', icono: 'sede', grupo: 'Cuenta' },
  { ruta: 'equipo', nombre: 'Equipo', icono: 'equipo', grupo: 'Cuenta' },
  { ruta: 'pagos', nombre: 'Mi plan', icono: 'plan', grupo: 'Cuenta' },
  { ruta: 'soporte', nombre: 'Soporte', icono: 'soporte', grupo: 'Cuenta' },
  { ruta: 'ayuda', nombre: 'Ayuda', icono: 'ayuda', grupo: 'Cuenta' },
];
const GRUPO: Record<InfoModulo['grupo'], string> = { Ventas: 'Ventas', Operación: 'Operación', Administración: 'Administración', Crecimiento: 'Crecimiento' };

function menuDe(modulos: Set<Modulo>, mensajes: boolean): ItemMenu[] {
  // Sin mensajes: inicio, módulos y cuenta; nada de chats, IA ni conexiones
  const items: ItemMenu[] = mensajes ? [...ANTES] : [{ ruta: '', nombre: 'Inicio', icono: 'tablero' }];
  if (mensajes && modulos.has('lotes')) items.splice(1, 0, { ruta: 'asistente', nombre: 'Asistente', icono: 'neuro', grupo: 'Ventas' });
  const mods = [...DE_MODULOS, ...NUEVOS].filter((m) => modulos.has(m)).map((m) => ({ ruta: MODULOS[m].ruta, nombre: MODULOS[m].nombre.replace(/ \(.*\)$/, '').replace(' y disponibilidad', '').replace(' y horas extra', ''), icono: MODULOS[m].icono, grupo: GRUPO[MODULOS[m].grupo] }));
  // Agrupados para que cada título salga una sola vez
  for (const g of ['Ventas', 'Operación', 'Administración', 'Crecimiento']) items.push(...mods.filter((x) => x.grupo === g));
  return [...items, ...(mensajes ? DESPUES : DESPUES.filter((x) => x.grupo === 'Cuenta'))];
}

export default async function LayoutNegocio({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await usuario();
  const { data: n } = await sb.from('negocios').select('id, nombre, plan, estado, agente_activo, agencia:agencias(nombre, logo_url, color_primario, color_secundario)').eq('id', id).maybeSingle();
  if (!n) notFound();
  const modulos = await modulosNegocio(sb, id, n.plan);
  const mensajes = conMensajes(n.plan), encendido = mensajes ? n.agente_activo : n.estado === 'activo';
  // Marca blanca: lo que la agencia personalizó reemplaza la marca de la plataforma
  const marca = marcaDeAgencia(n.agencia as unknown as Parameters<typeof marcaDeAgencia>[0]);
  const iniciales = String(n.nombre).split(' ').filter((p: string) => p.length > 2).map((p: string) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div style={estiloMarca(marca.colores)} className="min-h-screen">
      <Menu base={`/panel/${id}`} items={menuDe(modulos, mensajes)} marca={marca.nombre} logo={marca.logoPropio} logoCompleto={marca.logo?.oscuro}
        pie={<div className="rounded-xl bg-white/5 p-3 text-xs"><p className="text-white">{mensajes ? 'Plan ' : ''}{PLANES[n.plan as Plan].nombre}</p><p className="mt-0.5">{mensajes ? `${PLANES[n.plan as Plan].conversaciones.toLocaleString('es-CO')} conversaciones al mes · ${[...modulos].filter((m) => !PLANES[n.plan as Plan].modulos.includes(m)).length} módulos extra` : `${modulos.size} módulos activos`}</p><Link href={`/panel/${id}/pagos`} className="mt-2 inline-block text-primario-suave underline">Ver mi plan</Link></div>} />
      <div className="lg:pl-64">
        {DEMO && <div className="bg-primario-suave px-4 py-1.5 text-center text-xs text-primario-oscuro">Modo demo: así ve el panel el dueño del negocio. Nada se envía a WhatsApp ni a Meta. <Link prefetch={false} href="/demo/admin" className="font-semibold underline">Ver como administrador de {MARCA.corto}</Link></div>}
        <BarraSuperior titulo={n.nombre} iniciales={iniciales || 'N'}
          subtitulo={<><span className="chip">{PLANES[n.plan as Plan].nombre}</span><span className="flex items-center gap-1"><span className={`punto ${encendido ? 'bg-exito' : 'bg-tibio'}`} />{encendido ? (mensajes ? 'Agente activo' : 'Servicio activo') : n.estado === 'pausado' ? 'En pausa' : 'En implementación'}</span></>} />
        <main className="px-5 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
