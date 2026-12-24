import { desconectarTiktok } from '@/app/panel/[id]/integraciones/acciones';
import BotonConfirmar from '@/components/BotonConfirmar';

const AVISO: Record<string, string> = {
  ok: '¡TikTok conectado! Los mensajes nuevos llegan a Conversaciones.',
  cancelado: 'No se completó la autorización en TikTok.',
  permisos: 'Faltó autorizar los mensajes. Vuelve a conectar y deja activados todos los permisos.',
  general: 'Esa cuenta de TikTok es personal. Vincúlala primero a TikTok for Business (o verifica el negocio) y vuelve a conectar.',
  ocupada: 'Esa cuenta de TikTok ya está conectada a otra empresa de la plataforma.',
  error: 'No se pudo conectar TikTok. Inténtalo de nuevo en unos minutos.',
};

/** Conecta la cuenta de TikTok de la empresa. Mientras TikTok no apruebe la app, solo lo ve el administrador. */
export default function ConectarTiktok({ negocioId, listo, cuenta, aviso }: { negocioId: string; listo: boolean; cuenta: { usuario: string | null; renovacion_vence_at: string } | null; aviso?: string }) {
  const vence = cuenta && new Date(cuenta.renovacion_vence_at);
  const fecha = vence?.toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric' });
  const vencida = !!vence && vence < new Date();
  return (
    <section className="tarjeta p-6">
      <h2 className="text-2xl">TikTok</h2>
      <p className="mt-2 text-sm text-suave">El mismo agente responde los mensajes directos de tu TikTok. El cliente siempre escribe primero y hay 48 horas para contestarle.</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-suave">
        <li>Tu cuenta debe estar vinculada a TikTok for Business o ser una cuenta de negocio verificada.</li>
        <li>Antes de conectar, en la app de TikTok permite los mensajes directos de todos. Si no, los mensajes de personas nuevas no llegan.</li>
        <li>No funciona con cuentas creadas en Estados Unidos, el Espacio Económico Europeo, Suiza o el Reino Unido.</li>
      </ul>
      {!listo && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Falta que TikTok apruebe la app de la plataforma. Esta tarjeta solo la ves tú como administrador; tus clientes la verán cuando se active.</p>}
      {cuenta
        ? <form action={desconectarTiktok.bind(null, negocioId)} className="mt-4 flex flex-wrap items-center gap-3">
            <span className="chip">{vencida ? 'Permiso vencido' : 'Conectado'}{cuenta.usuario ? ` · @${cuenta.usuario}` : ''}</span>
            {listo && <a href={`/api/tiktok/conectar?n=${negocioId}`} className="text-sm underline">Volver a conectar</a>}
            <BotonConfirmar className="text-sm text-suave underline" pregunta="¿Desconectar TikTok? Se borran para siempre los mensajes de TikTok y los nombres de esos contactos. Las ventas y citas se conservan sin nombre.">Desconectar</BotonConfirmar>
            <span className="text-sm text-suave">{vencida ? `El permiso venció el ${fecha}. Vuelve a conectar la cuenta para seguir respondiendo.` : `Hay que volver a conectarla antes del ${fecha}.`}</span>
          </form>
        : listo
          ? <a href={`/api/tiktok/conectar?n=${negocioId}`} className="boton boton-primario mt-4">Conectar TikTok</a>
          : <button disabled className="boton boton-primario mt-4 cursor-not-allowed opacity-50">Conectar TikTok</button>}
      {aviso && AVISO[aviso] && <p className="mt-3 text-sm text-primario-oscuro">{AVISO[aviso]}</p>}
    </section>
  );
}
