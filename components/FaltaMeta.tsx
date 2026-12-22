/** Aviso cuando la plataforma todavía no tiene su app de Meta: sin ella la ventana de conexión no puede abrir. */
export default function FaltaMeta() {
  return <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Todavía no se puede conectar: falta configurar la app de Meta de la plataforma. Lo hace el administrador una sola vez para todas las empresas.</p>;
}
