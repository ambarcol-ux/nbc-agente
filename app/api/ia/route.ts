import { json, permiso } from '@/lib/api';
import { admin } from '@/lib/supabase';
import { DEMO } from '@/lib/demo';
import { cifrar } from '@/lib/cifrado';
import { probarClave } from '@/lib/claude';
import { contextoAgente, ensenar } from '@/lib/agente';
import { costoUsd, SIN_SALDO } from '@/lib/consumo-ia';

type Cuerpo =
  | { accion: 'ajustes'; negocio_id: string; ia_modo?: string; ia_reactivar_horas?: number | null; ia_modelo?: string; ia_aprender_solo?: boolean; ia_instrucciones?: string }
  | { accion: 'clave'; negocio_id: string; clave: string }
  | { accion: 'quitar_clave'; negocio_id: string }
  | { accion: 'ensenar'; negocio_id: string; texto: string };

/** Solo el dueño del negocio o NBC cambian la IA; el equipo puede enseñarle. */
async function puedeAjustar(sb: Awaited<ReturnType<typeof permiso>> & object, negocioId: string, agenciaId: string) {
  const uid = (await sb.sb.auth.getUser()).data.user?.id;
  if (!uid) return false;
  const { data } = await admin().from('miembros').select('rol, negocio_id, agencia_id').eq('user_id', uid);
  return (data ?? []).some((m) => (m.rol === 'dueno' && m.negocio_id === negocioId) || (m.rol === 'admin_agencia' && m.agencia_id === agenciaId));
}

export async function POST(req: Request) {
  const b = await req.json() as Cuerpo;
  const p = await permiso(b.negocio_id);
  if (!p) return json({ error: 'Sin permiso' }, 403);
  const sb = admin();

  if (b.accion === 'ensenar') {
    const texto = b.texto?.trim();
    if (!texto) return json({ error: 'Escribe algo' }, 400);
    const uid = (await p.sb.auth.getUser()).data.user?.id ?? null;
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
      return json({ error: SIN_SALDO.test((e as Error).message) ? 'La cuenta de Anthropic no tiene saldo.' : 'La IA no respondió. Intenta de nuevo.' }, 502);
    }
  }

  if (!(await puedeAjustar(p, p.negocio.id, p.negocio.agencia_id))) return json({ error: 'Solo el dueño del negocio puede cambiar la IA' }, 403);

  if (b.accion === 'ajustes') {
    const c: Record<string, unknown> = {};
    if (b.ia_modo !== undefined) { if (!['automatico', 'sugerir', 'apagado'].includes(b.ia_modo)) return json({ error: 'Modo no válido' }, 400); c.ia_modo = b.ia_modo; }
    if (b.ia_modelo !== undefined) { if (!['rapido', 'avanzado'].includes(b.ia_modelo)) return json({ error: 'Modelo no válido' }, 400); c.ia_modelo = b.ia_modelo; }
    if (b.ia_reactivar_horas !== undefined) {
      const h = b.ia_reactivar_horas === null ? null : Math.round(Number(b.ia_reactivar_horas));
      if (h !== null && !(h >= 1 && h <= 168)) return json({ error: 'Las horas van de 1 a 168' }, 400);
      c.ia_reactivar_horas = h;
    }
    if (b.ia_aprender_solo !== undefined) c.ia_aprender_solo = !!b.ia_aprender_solo;
    if (b.ia_instrucciones !== undefined) c.ia_instrucciones = String(b.ia_instrucciones).slice(0, 4000) || null;
    await sb.from('negocios').update(c).eq('id', p.negocio.id);
    return json({ ok: true });
  }

  if (b.accion === 'clave') {
    const clave = b.clave?.trim() ?? '';
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(clave)) return json({ error: 'La clave de Anthropic empieza por sk-ant- . Cópiala completa desde console.anthropic.com.' }, 400);
    if (!DEMO) { const prueba = await probarClave(clave); if (!prueba.ok) return json({ error: prueba.error }, 400); }
    await sb.from('negocios').update({ anthropic_clave: cifrar(clave), anthropic_clave_fin: clave.slice(-4), ia_sin_saldo_at: null }).eq('id', p.negocio.id);
    return json({ ok: true });
  }

  if (b.accion === 'quitar_clave') {
    await sb.from('negocios').update({ anthropic_clave: null, anthropic_clave_fin: null, ia_sin_saldo_at: null }).eq('id', p.negocio.id);
    return json({ ok: true });
  }
  return json({ error: 'Acción no válida' }, 400);
}
