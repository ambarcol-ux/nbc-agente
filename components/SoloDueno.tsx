/** Lo que ve una persona del equipo donde el dueño tiene los botones de conectar. */
export default function SoloDueno({ titulo, estado }: { titulo: string; estado?: string | null }) {
  return (
    <section className="tarjeta max-w-2xl p-6">
      <h2 className="text-2xl">{titulo}</h2>
      {estado && <p className="mt-3"><span className="chip">{estado}</span></p>}
      <p className="mt-2 text-sm text-suave">Solo el dueño del negocio puede cambiar esta conexión.</p>
    </section>
  );
}
