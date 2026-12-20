import Link from 'next/link';
import { MODULOS, type Modulo } from '@/lib/modulos';
import { conIva, pesos } from '@/lib/planes';

/** Lo que ve el negocio cuando entra a un módulo que no tiene activo. */
export default function SinModulo({ negocioId, modulo }: { negocioId: string; modulo: Modulo }) {
  const m = MODULOS[modulo];
  return (
    <div className="tarjeta max-w-2xl p-6">
      <span className="chip">Módulo</span>
      <h1 className="mt-3 text-3xl">{m.nombre}</h1>
      <p className="mt-2 text-suave">{m.incluye}.</p>
      <p className="mt-4 text-sm">{m.mensual == null ? 'Se cotiza según tu proceso.' : <>{pesos(conIva(m.mensual))} al mes con IVA ({pesos(m.mensual)} + IVA){m.implementacion ? `, más ${pesos(m.implementacion)} + IVA de implementación` : ''}.</>}</p>
      <Link href={`/panel/${negocioId}/modulos`} className="boton boton-primario mt-5 inline-block">Ver módulos y pedirlo</Link>
    </div>
  );
}
