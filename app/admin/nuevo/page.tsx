import { crearNegocio } from '../acciones';
import { PLANES } from '@/lib/planes';
import { SECTORES } from '@/lib/formulario';
import { LISTA_MODULOS, MODULOS } from '@/lib/modulos';

export default function Nuevo() {
  return (
    <form action={crearNegocio} className="tarjeta max-w-lg space-y-4 p-6">
      <h1 className="text-3xl">Cliente nuevo</h1>
      <p className="text-sm text-suave">Al crearlo, al dueño le llega por correo el acceso a su panel. Con Responde y Crece encuentra el formulario guiado y el video para conectar WhatsApp. Con Solo módulos no hay chats ni IA y se cobran únicamente los módulos; al terminar la implementación, enciende el servicio desde Clientes.</p>
      <label className="block"><span className="etiqueta">Nombre del negocio</span><input name="nombre" required className="campo mt-1" /></label>
      <label className="block"><span className="etiqueta">Plan</span><select name="plan" className="campo mt-1">{Object.entries(PLANES).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}</select></label>
      <label className="block"><span className="etiqueta">Sector</span><select name="sector" className="campo mt-1">{SECTORES.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
      <fieldset><legend className="etiqueta">Módulos aparte (Crece ya trae inventario y agenda; con Solo módulos no aplican los de mensajes)</legend>
        <div className="mt-1 grid grid-cols-2 gap-1 text-sm">{LISTA_MODULOS.map((m) => <label key={m} className="flex gap-1.5"><input type="checkbox" name="modulos" value={m} />{MODULOS[m].nombre}</label>)}</div></fieldset>
      <label className="block"><span className="etiqueta">Correo del dueño</span><input name="correo" type="email" className="campo mt-1" /></label>
      <label className="block"><span className="etiqueta">Contraseña inicial (opcional, mínimo 10 caracteres)</span><input name="clave" minLength={10} autoComplete="off" className="campo mt-1" /><span className="text-xs text-suave">Si la escribes, no se envía correo: tú le entregas el usuario y la contraseña. Si la dejas vacía, le llega un enlace.</span></label>
      <button className="boton boton-primario">Crear y enviar acceso</button>
    </form>
  );
}
