import Logo from '@/components/Logo';
import { MARCA } from '@/lib/marca';
import { DEMO } from '@/lib/demo';
import Link from 'next/link';
import Autodiagnostico from '@/components/Autodiagnostico';
import { PLANES, PLANES_PUBLICOS, INDICADORES, conIva, pesos, type PlanPublico } from '@/lib/planes';
import { MODULOS, MODULOS_CATALOGO, SEDE_ADICIONAL } from '@/lib/modulos';

const COSTOS: Record<PlanPublico, { filas: [string, string][]; nota: string }> = {
  responde: { filas: [['Mensajes de WhatsApp a Meta', '$0 a $10.000/mes'], ['Conversaciones extra', '$250 c/u']], nota: 'Normalmente, menos de $10.000 al mes.' },
  crece: { filas: [['Mensajes de WhatsApp a Meta, incluidos recordatorios de citas', '$10.000 a $30.000/mes'], ['Conversaciones extra', '$200 c/u']], nota: 'Normalmente, entre $10.000 y $30.000 al mes.' },
};
const GRUPOS = ['Ventas', 'Operación', 'Administración', 'Crecimiento'] as const;

const PASOS = [
  ['Tú, unos 30 minutos', 'Llenas el formulario guiado', 'Tu negocio, catálogo con precios, cómo vendes, preguntas frecuentes, objeciones y qué no debe decir el agente.'],
  ['Tú, 5 minutos', 'Conectas tu WhatsApp', 'Con un botón autorizas tu número oficial ante Meta, con un video de 2 minutos.'],
  ['Nosotros, 2 a 3 días hábiles', 'Configuramos y probamos', 'Nuestro equipo técnico carga tu información, ajusta el agente y lo prueba con 20 preguntas reales antes de activarlo.'],
  ['Tú, la primera semana', 'Afinamos con conversaciones reales', 'El agente marca lo que no supo responder; tú lo contestas en el panel con un toque y desde ahí lo sabe.'],
];

export default function Inicio() {
  const planes = PLANES_PUBLICOS.map((p) => [p, PLANES[p]] as const);
  return (
    <main>
      <header className="sticky top-0 z-10 border-b border-borde bg-fondo/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <Logo />
          <nav className="flex items-center gap-4 text-sm">
            <a href="#planes" className="hidden text-suave sm:inline">Planes</a>
            <a href="#modulos" className="hidden text-suave sm:inline">Módulos</a>
            <a href="#diagnostico" className="hidden text-suave sm:inline">¿Qué plan necesito?</a>
            {DEMO && <Link prefetch={false} href="/demo/cliente" className="boton boton-primario py-1.5">Ver la demo</Link>}
            <Link href="/entrar" className="boton boton-linea py-1.5">Entrar</Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-2 md:py-24">
        <div>
          <h1 className="text-5xl leading-tight md:text-6xl">Tu negocio responde en segundos. <em className="pr-2 text-primario">Tú</em> te dedicas a atraer clientes.</h1>
          <p className="mt-6 text-lg text-suave">Un CRM con inteligencia artificial en WhatsApp, Instagram y Messenger que ya viene {MARCA.textos.entrenado}. Responde de día y de noche, entiende notas de voz y clasifica a cada cliente. Cuando lo necesites, le sumas módulos para tu operación: inventario, agenda, contratos, caja, facturación electrónica, nómina y más.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#planes" className="boton boton-primario">Ver planes</a>
            <a href="#diagnostico" className="boton boton-linea">¿Qué plan necesito?</a>
          </div>
        </div>
        <div className="tarjeta relative mx-auto w-full max-w-sm p-4">
          <div className="flex items-center gap-3 border-b border-borde pb-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-primario-suave text-xs">AR</span>
            <div><p className="font-medium">Arepas La Llanera</p><p className="text-xs text-suave">en línea · responde el agente</p></div>
          </div>
          <div className="space-y-3 py-4 text-sm">
            <p className="max-w-[80%] rounded-2xl rounded-tl-none bg-burbuja p-3">Hola, ¿hacen domicilios a La Esperanza? ¿Cuánto vale el combo familiar?<span className="block text-right text-[10px] text-suave">9:47 p. m.</span></p>
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-tr-none bg-primario-suave p-3">¡Hola! Sí llegamos a La Esperanza en unos 35 minutos. El combo familiar trae 6 arepas y 2 jugos por $48.000. Hoy es el más pedido. ¿Te lo envío ya?<span className="block text-right text-[10px] text-suave">9:47 p. m.</span></p>
            <p className="max-w-[60%] rounded-2xl rounded-tl-none bg-burbuja p-3">▶ ▂▅▃▆▂▅▃▂ 0:06</p>
          </div>
          <div className="absolute -bottom-6 right-[-10px] rounded-xl bg-crema p-3 text-xs text-texto shadow-xl">
            <p className="font-semibold">Nuevo cliente en el CRM</p>
            <p><span className="text-red-600">●</span> Caliente · Domicilio · $48.000</p>
            <p className="opacity-70">Origen: anuncio de Instagram</p>
          </div>
        </div>
      </section>

      <section id="planes" className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-4xl md:text-5xl">Dos planes para empezar y los módulos que necesites</h2>
        <p className="mt-3 max-w-3xl text-suave">Empiezas con el CRM con IA y agregas módulos cuando los necesites, sin perder tus datos. Todo es digital: nosotros hacemos la implementación y tú solo llenas un formulario guiado de unos 30 minutos. Precios en pesos colombianos con IVA del 19 % incluido; debajo de cada uno ves el valor antes de IVA y el IVA.</p>
        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {planes.map(([id, p]) => (
            <article key={id} className="tarjeta flex flex-col p-6">
              <p className="text-sm text-primario-oscuro">{p.para}</p>
              <p className="mt-2 rounded-md bg-fondo px-3 py-1 text-sm text-suave">{p.equipo}</p>
              <h3 className="mt-4 text-4xl">{p.nombre}</h3>
              <p className="mt-2"><span className="font-serif text-4xl">{pesos(conIva(p.mensualidad))}</span> <span className="text-suave">al mes, IVA incluido</span></p>
              <p className="text-xs text-suave">{pesos(p.mensualidad)} + IVA {pesos(conIva(p.mensualidad) - p.mensualidad)}</p>
              <p className="mt-4 rounded-lg bg-fondo p-3 text-sm"><b>{pesos(conIva(p.implementacion))}</b> una sola vez, IVA incluido ({pesos(p.implementacion)} + IVA {pesos(conIva(p.implementacion) - p.implementacion)}). Implementación: conectamos tu WhatsApp oficial, cargamos la información de tu negocio, ajustamos el agente y lo probamos.</p>
              <p className="mt-5 text-sm font-medium text-primario-oscuro">Todo lo que incluye</p>
              <ul className="mt-2 flex-1 space-y-2 text-sm">
                {p.incluye.map((x) => <li key={x} className="flex gap-2"><span className="text-primario">✓</span>{x}</li>)}
              </ul>
              <div className="mt-5 rounded-xl bg-crema p-4 text-sm text-texto">
                <p className="font-semibold">Costos aparte, a tu nombre</p>
                {COSTOS[id].filas.map(([a, b]) => <p key={a} className="mt-1 flex justify-between gap-3 border-b border-black/10 pb-1"><span className="opacity-75">{a}</span><span className="whitespace-nowrap font-medium">{b}</span></p>)}
                <p className="mt-2 font-medium">{COSTOS[id].nota}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="modulos" className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-4xl md:text-5xl">Módulos para tu operación</h2>
        <p className="mt-3 max-w-3xl text-suave">Cada módulo cuesta {pesos(50000)} o {pesos(75000)} al mes antes de IVA, más una implementación corta. Todos trabajan con los mismos clientes, sedes y equipo, y la IA usa su información para responder. Sede adicional: {pesos(SEDE_ADICIONAL)} al mes.</p>
        {GRUPOS.map((g) => (
          <div key={g} className="mt-8">
            <h3 className="text-2xl">{g}</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MODULOS_CATALOGO.filter((m) => MODULOS[m].grupo === g).map((m) => (
                <div key={m} className="tarjeta p-5">
                  <h4 className="text-lg font-semibold">{MODULOS[m].nombre}</h4>
                  <p className="mt-1 text-sm text-suave">{MODULOS[m].incluye}.</p>
                  <p className="mt-3 text-sm">{PLANES.crece.modulos.includes(m) ? <span className="chip mr-2">Incluido en Crece</span> : null}{MODULOS[m].mensual == null ? 'Se cotiza' : <><b>{pesos(conIva(MODULOS[m].mensual!))}</b>/mes con IVA</>}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
        <p className="mt-6 text-sm text-suave">Ejemplo: Crece + Contratos y firma + Caja y finanzas = {pesos(PLANES.crece.implementacion + (MODULOS.contratos.implementacion ?? 0) + (MODULOS.caja.implementacion ?? 0))} de implementación y {pesos(PLANES.crece.mensualidad + (MODULOS.contratos.mensual ?? 0) + (MODULOS.caja.mensual ?? 0))} al mes, antes de IVA.</p>
      </section>

      <section id="diagnostico" className="mx-auto max-w-3xl px-5 py-10">
        <Autodiagnostico />
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-4xl md:text-5xl">Nosotros lo implementamos. <em className="text-primario-oscuro">Tú dedicas menos de una hora.</em></h2>
        <p className="mt-3 max-w-3xl text-suave">El agente ya viene {MARCA.textos.entrenado}. Tú nos cuentas sobre tu negocio en un formulario y nuestro equipo técnico lo deja funcionando en unos 3 días hábiles.</p>
        <ol className="mt-8 grid gap-4 md:grid-cols-4">
          {PASOS.map(([quien, titulo, texto]) => (
            <li key={titulo} className="border-t border-primario/40 pt-4"><p className="text-xs text-primario-oscuro">{quien}</p><h3 className="mt-1 text-2xl">{titulo}</h3><p className="mt-2 text-sm text-suave">{texto}</p></li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-10">
        <h2 className="text-4xl">Soporte y acompañamiento en cada plan</h2>
        <p className="mt-3 max-w-3xl text-suave">El soporte técnico lo da nuestro equipo técnico por WhatsApp, de lunes a viernes de 8 a. m. a 6 p. m. Si el agente deja de responder, lo atendemos en máximo 2 horas hábiles en cualquier plan.</p>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-suave"><tr><th className="py-2">Plan</th><th>Respuesta a solicitudes</th><th>Cambios de información hechos por nosotros</th><th>Acompañamiento de resultados</th></tr></thead>
            <tbody>
              {planes.map(([id, p]) => (
                <tr key={id} className="border-t border-borde"><td className="py-3 font-serif text-xl">{p.nombre}</td><td>{p.respuestaSoporte}</td><td>{p.cambiosMes} al mes</td>
                  <td>Reporte automático de resultados por WhatsApp cada 15 días</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-suave">Los módulos tienen el soporte de tu plan. Cambios sencillos, como precios u horarios, los puedes hacer tú mismo en el panel. No se incluyen la capacitación de personal nuevo, la carga de datos después de la implementación ni los cambios a la medida: se cobran a $60.000 la hora.</p>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-4xl">Lo que verás en tu tablero</h2>
        <p className="mt-3 text-suave">El CRM empieza a guardar datos desde la primera conversación.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {INDICADORES.map((i) => (
            <div key={i.clave} className="tarjeta p-5"><span className="chip">{i.modulo ? 'Módulo de pauta' : `Desde ${PLANES[i.desde].nombre}`}</span><h3 className="mt-3 text-2xl">{i.nombre}</h3><p className="mt-1 text-sm text-suave">{i.detalle}</p></div>
          ))}
        </div>
      </section>

      <footer className="border-t border-borde py-10 text-center text-sm text-suave">
        <p className="font-serif text-lg text-texto">{MARCA.nombre}</p>
        <p>Villavicencio, Meta · Tratamiento de datos conforme a la Ley 1581 de 2012 · <Link href="/privacidad" className="underline">Política de privacidad</Link> · <Link href="/terminos" className="underline">Términos de uso</Link></p>
      </footer>
    </main>
  );
}
