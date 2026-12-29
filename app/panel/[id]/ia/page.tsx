import { exigeMensajes } from '@/lib/guardia';
import { MARCA } from '@/lib/marca';
import Link from 'next/link';
import { admin, sesion, usuario } from '@/lib/supabase';
import AjustesIA, { ClaveAnthropic, EnsenarIA } from '@/components/AjustesIA';

const TRM = Number(process.env.COSTO_TRM ?? 4000);

export default async function PaginaIA({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await exigeMensajes(id);
  const sb = await usuario();
  const s = await sesion();
  const inicioMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const [{ data: n }, { data: chat }, { data: consumo }, { count: pausados }, { count: pendientes }, { data: rol }] = await Promise.all([
    sb.from('negocios').select('agencia_id, agente_activo, ia_modo, ia_reactivar_horas, ia_modelo, ia_aprender_solo, ia_instrucciones, ia_sin_saldo_at, anthropic_clave_fin').eq('id', id).single(),
    sb.from('ia_chat').select('id, rol, texto, guardado').eq('negocio_id', id).order('created_at', { ascending: false }).limit(30),
    sb.from('consumo').select('tipo, cantidad').eq('negocio_id', id).in('tipo', ['ia_usd', 'tokens_entrada', 'tokens_salida']).gte('created_at', inicioMes),
    sb.from('contactos').select('id', { count: 'exact', head: true }).eq('negocio_id', id).eq('en_humano', true),
    sb.from('preguntas').select('id', { count: 'exact', head: true }).eq('negocio_id', id).eq('aprobada', false),
    s ? admin().from('miembros').select('rol, negocio_id, agencia_id').eq('user_id', s.userId) : Promise.resolve({ data: [] }),
  ]);
  if (!n) return null;
  const puedeEditar = (rol ?? []).some((m) => (m.rol === 'dueno' && m.negocio_id === id) || (m.rol === 'admin_agencia' && m.agencia_id === n.agencia_id));
  const suma = (t: string) => (consumo ?? []).filter((c) => c.tipo === t).reduce((a, c) => a + Number(c.cantidad), 0);
  const usd = suma('ia_usd');
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl">Inteligencia artificial</h1><p className="text-sm text-suave">Cómo responde tu agente, con qué cuenta y qué sabe.</p></div>
      {!n.agente_activo && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Tu agente todavía está en implementación. Estos ajustes empiezan a aplicar cuando {MARCA.corto} lo active.</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tarjeta p-5"><p className="text-sm text-suave">Consumo de IA este mes</p><p className="mt-1 font-serif text-2xl">${Math.round(usd * TRM).toLocaleString('es-CO')}</p><p className="text-xs text-suave">US${usd.toFixed(2)} · {Math.round((suma('tokens_entrada') + suma('tokens_salida')) / 1000).toLocaleString('es-CO')} mil tokens</p></div>
        <Link href={`/panel/${id}/conversaciones`} className="tarjeta p-5 hover:border-primario"><p className="text-sm text-suave">Chats con la IA pausada</p><p className="mt-1 font-serif text-2xl">{pausados ?? 0}</p><p className="text-xs text-primario-oscuro">Los atiende tu equipo →</p></Link>
        <Link href={`/panel/${id}/conocimiento`} className="tarjeta p-5 hover:border-primario"><p className="text-sm text-suave">Lo que aprendió, por aprobar</p><p className="mt-1 font-serif text-2xl">{pendientes ?? 0}</p><p className="text-xs text-primario-oscuro">Revisar →</p></Link>
      </div>
      <AjustesIA negocioId={id} puedeEditar={puedeEditar} inicial={{ ia_modo: n.ia_modo, ia_reactivar_horas: n.ia_reactivar_horas, ia_modelo: n.ia_modelo, ia_aprender_solo: n.ia_aprender_solo, ia_instrucciones: n.ia_instrucciones }} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ClaveAnthropic negocioId={id} fin={n.anthropic_clave_fin} sinSaldo={!!n.ia_sin_saldo_at} puedeEditar={puedeEditar} />
        <EnsenarIA negocioId={id} chat={(chat ?? []).reverse()} />
      </div>
    </div>
  );
}
