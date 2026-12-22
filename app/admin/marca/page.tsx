import { marcaDeAgencia } from '@/lib/marca';
import { usuario } from '@/lib/supabase';
import { guardarMarca } from '../acciones';

export default async function Marca() {
  const { data: a } = await (await usuario()).from('agencias').select('*').limit(1).single();
  const marca = marcaDeAgencia(a);
  return (
    <form action={guardarMarca} className="tarjeta max-w-lg space-y-4 p-6">
      <h1 className="text-3xl">Marca blanca</h1>
      <p className="text-sm text-suave">Logo, colores y dominio que ven tus clientes en su panel.</p>
      {[['nombre', 'Nombre', marca.nombre], ['logo_url', 'URL del logo', a?.logo_url], ['dominio', 'Dominio (por ejemplo panel.tunegocio.co)', a?.dominio], ['whatsapp_soporte', 'WhatsApp de soporte (57…)', a?.whatsapp_soporte]].map(([k, n, v]) => (
        <label key={k} className="block"><span className="etiqueta">{n}</span><input name={k} defaultValue={v ?? ''} className="campo mt-1" /></label>
      ))}
      <div className="flex gap-4">
        <label><span className="etiqueta">Color principal</span><input type="color" name="color_primario" defaultValue={marca.colores.primario} className="mt-1 block h-10 w-20" /></label>
        <label><span className="etiqueta">Color oscuro (enlaces y textos de acento)</span><input type="color" name="color_secundario" defaultValue={marca.colores.oscuro} className="mt-1 block h-10 w-20" /></label>
      </div>
      <button className="boton boton-primario">Guardar</button>
    </form>
  );
}
