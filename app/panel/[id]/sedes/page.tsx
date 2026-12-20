import { revalidatePath } from 'next/cache';
import { permiso } from '@/lib/api';
import { usuario } from '@/lib/supabase';
import { SEDE_ADICIONAL } from '@/lib/modulos';
import { conIva, pesos } from '@/lib/planes';

async function guardar(negocioId: string, f: FormData) {
  'use server';
  const p = await permiso(negocioId);
  if (!p) return;
  const id = String(f.get('id') || '');
  const fila = { nombre: String(f.get('nombre') || '').trim(), direccion: String(f.get('direccion') || '') || null, telefono: String(f.get('telefono') || '') || null };
  if (!fila.nombre) return;
  if (id) await p.sb.from('sedes').update(fila).eq('id', id).eq('negocio_id', negocioId);
  else await p.sb.from('sedes').insert({ ...fila, negocio_id: negocioId });
  revalidatePath(`/panel/${negocioId}`, 'layout');
}

async function cambiar(negocioId: string, sedeId: string, activa: boolean) {
  'use server';
  const p = await permiso(negocioId);
  if (!p) return;
  await p.sb.from('sedes').update({ activa }).eq('id', sedeId).eq('negocio_id', negocioId).eq('principal', false);
  revalidatePath(`/panel/${negocioId}/sedes`);
}

// Sedes: inventario, caja, agenda, personas y el tablero gerencial se llevan por sede
export default async function Sedes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await (await usuario()).from('sedes').select('*').eq('negocio_id', id).order('principal', { ascending: false }).order('nombre');
  const sedes = data ?? [];
  const activas = sedes.filter((s) => s.activa).length;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl">Sedes</h1>
      <p className="max-w-3xl text-sm text-suave">La primera sede viene con tu plan. Cada sede adicional activa cuesta {pesos(conIva(SEDE_ADICIONAL))} al mes con IVA y se suma a tu mensualidad. Hoy tienes {activas} {activas === 1 ? 'sede activa' : 'sedes activas'}.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {sedes.map((s) => (
          <form key={s.id} action={guardar.bind(null, id)} className={`tarjeta grid gap-2 p-5 ${s.activa ? '' : 'opacity-60'}`}>
            <input type="hidden" name="id" value={s.id} />
            <div className="flex items-center gap-2">{s.principal && <span className="chip">Principal</span>}{!s.activa && <span className="chip">Inactiva</span>}</div>
            <label><span className="etiqueta">Nombre</span><input name="nombre" defaultValue={s.nombre} className="campo" /></label>
            <label><span className="etiqueta">Dirección</span><input name="direccion" defaultValue={s.direccion ?? ''} className="campo" /></label>
            <label><span className="etiqueta">Teléfono</span><input name="telefono" defaultValue={s.telefono ?? ''} className="campo" /></label>
            <div className="flex gap-2"><button className="boton boton-linea text-sm">Guardar</button>
              {!s.principal && <button formAction={cambiar.bind(null, id, s.id, !s.activa)} className="text-sm text-suave underline">{s.activa ? 'Desactivar' : 'Activar'}</button>}</div>
          </form>
        ))}
        <form action={guardar.bind(null, id)} className="tarjeta grid content-start gap-2 border-dashed p-5">
          <h2 className="text-lg">Sede nueva</h2>
          <label><span className="etiqueta">Nombre</span><input name="nombre" required className="campo" placeholder="Sede Centro" /></label>
          <label><span className="etiqueta">Dirección</span><input name="direccion" className="campo" placeholder="Cra. 33 # 15-20, Villavicencio" /></label>
          <label><span className="etiqueta">Teléfono</span><input name="telefono" className="campo" /></label>
          <button className="boton boton-primario text-sm">Agregar sede (+{pesos(SEDE_ADICIONAL)}/mes)</button>
        </form>
      </div>
    </div>
  );
}
