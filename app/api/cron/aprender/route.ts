import { cronValido, json } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { aprenderDeChats, contextoAgente } from '@/lib/agente';
import { costoUsd } from '@/lib/consumo-ia';

// Una vez al día: la IA lee los chats donde respondió una persona y propone preguntas frecuentes nuevas.
// Quedan sin aprobar en "Lo que sabe el agente" para que el dueño las revise (como el "Aprende sola" del ERP).
export async function GET(req: Request) {
  if (!cronValido(req)) return json({ error: 'No autorizado' }, 401);
  const sb = admin();
  const { data: negocios } = await sb.from('negocios').select('id, ia_aprendio_at').eq('ia_aprender_solo', true).eq('agente_activo', true).neq('ia_modo', 'apagado').not('anthropic_clave', 'is', null);
  const r = { negocios: 0, propuestas: 0 };
  for (const n of negocios ?? []) {
    const desde = n.ia_aprendio_at ?? new Date(Date.now() - 864e5).toISOString();
    const { data: humanos } = await sb.from('mensajes').select('contacto_id').eq('negocio_id', n.id).eq('autor', 'humano').gte('created_at', desde).limit(200);
    const ids = [...new Set((humanos ?? []).map((m) => m.contacto_id))].slice(0, 15);
    await sb.from('negocios').update({ ia_aprendio_at: new Date().toISOString() }).eq('id', n.id);
    if (!ids.length) continue;
    const { data: msgs } = await sb.from('mensajes').select('contacto_id, autor, texto, created_at').in('contacto_id', ids).gte('created_at', desde).not('texto', 'is', null).order('created_at').limit(600);
    const texto = ids.map((id, k) => `### Conversación ${k + 1}\n` + (msgs ?? []).filter((m) => m.contacto_id === id && m.autor !== 'sistema')
      .map((m) => `${m.autor === 'cliente' ? 'Cliente' : m.autor === 'humano' ? 'Persona del negocio' : 'Agente'}: ${m.texto}`).join('\n')).join('\n\n');
    try {
      const ctx = await contextoAgente(sb, n.id);
      const a = await aprenderDeChats(ctx, texto.slice(0, 60_000));
      if (a.uso) await sb.from('consumo').insert({ negocio_id: n.id, tipo: 'ia_usd', cantidad: costoUsd(a.modelo, a.uso) });
      if (a.lista.length) await sb.from('preguntas').insert(a.lista.map((x) => ({ negocio_id: n.id, pregunta: x.pregunta, respuesta: x.respuesta, origen: 'aprendida', aprobada: false })));
      r.negocios++; r.propuestas += a.lista.length;
    } catch (e) { console.error('[aprender]', n.id, (e as Error).message); }
  }
  return json(r);
}
