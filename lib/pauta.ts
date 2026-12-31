// Plan Crece: lectura de gasto por anuncio en Meta (API de Marketing, solo lectura).
import { abrir } from './cifrado';
import { GRAPH } from './whatsapp';

export type GastoAnuncio = { anuncio_id: string; anuncio: string; gasto: number };

export async function gastoPorAnuncio(cuenta: string, token: string, desde: string, hasta: string): Promise<GastoAnuncio[]> {
  const id = cuenta.startsWith('act_') ? cuenta : `act_${cuenta}`;
  const q = new URLSearchParams({ level: 'ad', fields: 'ad_id,ad_name,spend', time_range: JSON.stringify({ since: desde, until: hasta }), limit: '500' });
  const r = await fetch(`${GRAPH()}/${id}/insights?${q}`, { headers: { Authorization: `Bearer ${abrir(token)}` } });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(`Meta insights ${r.status}: ${JSON.stringify(j?.error)}`), { meta: j?.error });
  return (j.data ?? []).map((x: { ad_id: string; ad_name: string; spend: string }) => ({ anuncio_id: x.ad_id, anuncio: x.ad_name, gasto: Number(x.spend) }));
}
