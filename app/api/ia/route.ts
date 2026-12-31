import { z } from 'zod';
import { json, leer, permiso, permisoDueno } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { frenar } from '@/lib/limites';
import { DEMO } from '@/lib/demo';
import { cifrar } from '@/lib/cifrado';
import { probarClave, problemaDeClave } from '@/lib/claude';
import { contextoAgente, ensenar } from '@/lib/agente';
import { costoUsd } from '@/lib/consumo-ia';

const Base = { negocio_id: z.string().uuid() };
const Cuerpo = z.discriminatedUnion('accion', [
  z.object({ ...Base, accion: z.literal('ajustes'), ia_modo: z.enum(['automatico', 'sugerir', 'apagado']).optional(), ia_modelo: z.enum(['rapido', 'avanzado']).optional(),
    ia_reactivar_horas: z.number().int().min(1).max(168).nullable().optional(), ia_aprender_solo: z.boolean().optional(), ia_instrucciones: z.string().nullish() }),
  z.object({ ...Base, accion: z.literal('clave'), clave: z.string().max(500) }),
  z.object({ ...Base, accion: z.literal('quitar_clave') }),
  z.object({ ...Base, accion: z.literal('ensenar'), texto: z.string().trim().min(1).max(5000) }),
]);

export async function POST(req: Request) {
  const b = await leer(req, Cuerpo);
  if (!b) return json({ error: 'Revisa lo que escribiste e intenta de nuevo.' }, 400);
  const p = await permiso(b.negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const sb = admin();

  if (b.accion === 'ensenar') {
    const { texto } = b, uid = p.uid;
    const alto = await frenar(req, uid, 'ia', 'ia_dia');
    if (alto) return alto;
    await sb.from('ia_chat').insert({ negocio_id: p.negocio.id, rol: 'dueno', texto, user_id: uid });
    if (DEMO) {
      const r = 'Listo, lo guardé en lo que sé (modo demo: en la versión real lo redacta la IA).';
      await sb.from('ia_chat').insert({ negocio_id: p.negocio.id, rol: 'ia', texto: r, guardado: texto.slice(0, 40) });
      return json({ ok: true });
    }
    const { data: hist } = await sb.from('ia_chat').select('rol, texto').eq('negocio_id', p.negocio.id).order('created_at', { ascending: false }).limit(20);
    try {
      const ctx = await contextoAgente(sb, p.negocio.id);
      const r = await ensenar(ctx, (hist ?? []).reverse() as { rol: 'dueno' | 'ia'; texto: string }[]);
      if (r.uso) await sb.from('consumo').insert({ negocio_id: p.negocio.id, tipo: 'ia_usd', cantidad: costoUsd(r.modelo, r.uso) });
      if (!r.salida) return json({ error: 'La IA no pudo responder.' }, 422);
      let guardado: string | null = null;
      if (r.salida.guardar && r.salida.contenido.trim()) {
        guardado = r.salida.titulo.trim() || 'Dato del dueño';
        await sb.from('conocimiento').insert({ negocio_id: p.negocio.id, tipo: 'texto', titulo: guardado, contenido: r.salida.contenido.trim(), procesado: true });
      }
      await sb.from('ia_chat').insert({ negocio_id: p.negocio.id, rol: 'ia', texto: r.salida.respuesta, guardado });
      return json({ ok: true });
    } catch (e) {
      return json({ error: problemaDeClave(e) ?? 'La IA no respondió. Intenta de nuevo.' }, 502);
    }
  }

  // Solo el dueño del negocio o la agencia cambian la IA; el equipo puede enseñarle
  if (!(await permisoDueno(p.negocio.id))) return json({ error: 'Solo el dueño del negocio puede cambiar la IA' }, 403);

  if (b.accion === 'ajustes') {
    const c: Record<string, unknown> = {};
    if (b.ia_modo !== undefined) c.ia_modo = b.ia_modo;
    if (b.ia_modelo !== undefined) c.ia_modelo = b.ia_modelo;
    if (b.ia_reactivar_horas !== undefined) c.ia_reactivar_horas = b.ia_reactivar_horas;
    if (b.ia_aprender_solo !== undefined) c.ia_aprender_solo = b.ia_aprender_solo;
    if (b.ia_instrucciones !== undefined) c.ia_instrucciones = (b.ia_instrucciones ?? '').slice(0, 4000) || null;
    await sb.from('negocios').update(c).eq('id', p.negocio.id);
    return json({ ok: true });
  }

  if (b.accion === 'clave') {
    const clave = b.clave.trim();
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(clave)) return json({ error: 'La clave de Anthropic empieza por sk-ant- . Cópiala completa desde console.anthropic.com.' }, 400);
    if (!DEMO) { const prueba = await probarClave(clave); if (!prueba.ok) return json({ error: prueba.error }, 400); }
    await sb.from('negocios').update({ anthropic_clave: cifrar(clave), anthropic_clave_fin: clave.slice(-4), ia_sin_saldo_at: null }).eq('id', p.negocio.id);
    return json({ ok: true });
  }

  // quitar_clave
  await sb.from('negocios').update({ anthropic_clave: null, anthropic_clave_fin: null, ia_sin_saldo_at: null }).eq('id', p.negocio.id);
  return json({ ok: true });
}
