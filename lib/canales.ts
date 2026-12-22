// Canales de mensajería: WhatsApp (Cloud API) e Instagram / Messenger (Messenger Platform).
import * as wa from './whatsapp';
import { DEMO } from './demo';

// En modo demo no se envía nada: se simula el envío
const simulado = (tipo: TipoCanal): Canal => ({ tipo, texto: async () => `demo-${Date.now()}`, botones: async () => `demo-${Date.now()}`, plantilla: async () => `demo-${Date.now()}` });

export type TipoCanal = 'whatsapp' | 'instagram' | 'messenger';
export type Boton = { id: string; titulo: string };

export interface Canal {
  tipo: TipoCanal;
  texto(a: string, t: string): Promise<string | undefined>;
  botones(a: string, t: string, b: Boton[]): Promise<string | undefined>;
  audio?(a: string, datos: ArrayBuffer): Promise<string | undefined>;
  leido?(id: string): Promise<void>;
  /** Baja un archivo que mandó el cliente (solo WhatsApp, que lo guarda por su id) */
  descargar?(mediaId: string): Promise<{ datos: ArrayBuffer; mime: string }>;
  /** Plantilla aprobada (solo WhatsApp, fuera de la ventana de 24 h) */
  plantilla?(a: string, nombre: string, variables: string[]): Promise<string | undefined>;
}

export function canalWhatsapp(phoneNumberId: string, token: string): Canal {
  if (DEMO) return simulado('whatsapp');
  const c = { phoneNumberId, token };
  return {
    tipo: 'whatsapp',
    texto: (a, t) => wa.enviarTexto(c, a, t),
    botones: async (a, t, b) => b.length <= 3 ? wa.enviarBotones(c, a, t, b) : wa.enviarLista(c, a, t, 'Ver horarios', b),
    audio: (a, d) => wa.enviarAudio(c, a, d),
    leido: (id) => wa.marcarLeido(c, id),
    descargar: (id) => wa.descargarMedia(token, id),
    plantilla: (a, n, v) => wa.enviarPlantilla(c, a, n, v),
  };
}

/** Nombre de quien escribe por Instagram o Messenger. Si Meta no lo entrega, el chat sigue sin nombre. */
export async function nombrePerfil(tipo: TipoCanal, id: string, pageToken: string): Promise<string | undefined> {
  try {
    const r = await fetch(`${wa.GRAPH()}/${id}?fields=${tipo === 'instagram' ? 'name,username' : 'first_name,last_name'}`, { headers: { Authorization: `Bearer ${pageToken}` }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return undefined;
    const j = await r.json() as { name?: string; username?: string; first_name?: string; last_name?: string };
    return j.name || (j.username ? `@${j.username}` : '') || [j.first_name, j.last_name].filter(Boolean).join(' ') || undefined;
  } catch { return undefined; }
}

export function canalMeta(tipo: 'instagram' | 'messenger', pageToken: string): Canal {
  if (DEMO) return simulado(tipo);
  const enviar = async (a: string, message: object) => {
    const r = await fetch(`${wa.GRAPH()}/me/messages`, { method: 'POST', headers: { Authorization: `Bearer ${pageToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: a }, messaging_type: 'RESPONSE', message }) });
    const j = await r.json();
    if (!r.ok) throw new Error(`Meta ${tipo} ${r.status}: ${JSON.stringify(j.error)}`);
    return j.message_id as string | undefined;
  };
  return {
    tipo,
    texto: (a, t) => enviar(a, { text: t.slice(0, 1000) }),
    botones: (a, t, b) => enviar(a, { text: t.slice(0, 1000), quick_replies: b.slice(0, 13).map((x) => ({ content_type: 'text', title: x.titulo.slice(0, 20), payload: x.id })) }),
  };
}
