// Marketing con IA: contenido para redes, correos, promociones e informe de anuncios con el tono del negocio.
// El consumo de IA de cada pieza se guarda en dólares y se cobra al costo más 30 % (lib/facturacion.ts).
import Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import { costoUsd } from './consumo-ia';
import { textoFormulario } from './formulario';

let cliente: Anthropic | null = null;
export const MODELO_MARKETING = process.env.MARKETING_MODELO || 'claude-sonnet-5-5';

export const TIPOS_PIEZA: Record<string, { nombre: string; pide: string }> = {
  post: { nombre: 'Publicación para Instagram o Facebook', pide: 'una publicación con texto para el feed (máximo 120 palabras), 3 a 5 hashtags locales y una idea concreta de imagen o carrusel' },
  historia: { nombre: 'Historias (3)', pide: 'una secuencia de 3 historias: texto corto de cada una, idea visual y la llamada a la acción final con sticker' },
  reel: { nombre: 'Guion de reel', pide: 'un guion de reel de 20 a 30 segundos: gancho de los primeros 3 segundos, escenas con lo que se ve y lo que se dice, texto en pantalla y cierre' },
  correo: { nombre: 'Correo', pide: 'un correo con asunto (y una alternativa), preencabezado, cuerpo breve y un botón con su texto' },
  promocion: { nombre: 'Promoción', pide: 'una promoción concreta con nombre, condiciones claras y vigencia, el mensaje de WhatsApp para enviarla y el texto para redes' },
  informe_anuncios: { nombre: 'Informe de anuncios', pide: 'una lectura sencilla del rendimiento de los anuncios: qué funcionó, qué no, y tres acciones para la próxima semana' },
};

/** Genera una pieza con la información del negocio y la guarda con su costo. */
export async function generarPieza(sb: SupabaseClient, negocioId: string, tipo: string, tema: string, datosAnuncios?: string) {
  const t = TIPOS_PIEZA[tipo];
  if (!t) throw new Error('Tipo no válido');
  const [{ data: n }, { data: form }] = await Promise.all([
    sb.from('negocios').select('nombre, sector').eq('id', negocioId).single(),
    sb.from('formularios').select('datos').eq('negocio_id', negocioId).maybeSingle(),
  ]);
  const r = await (cliente ??= new Anthropic()).messages.create({
    model: MODELO_MARKETING, max_tokens: 3000, output_config: { effort: 'low' },
    system: `Eres el creativo de marketing de ${n?.nombre}, un negocio de ${n?.sector} en Colombia. Escribes en español de Colombia, cálido y directo, con el tono de la marca. Usa solo datos reales del negocio (precios, horarios, productos); si falta uno, deja [dato por confirmar]. Nada de promesas que el negocio no pueda cumplir.\n\n${textoFormulario(form?.datos ?? {})}`,
    messages: [{ role: 'user', content: `Escribe ${t.pide}. Tema u objetivo: ${tema || 'el producto más vendido'}.${datosAnuncios ? `\n\nDatos de los anuncios:\n${datosAnuncios}` : ''}` }],
  });
  const contenido = r.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
  const costo = costoUsd(MODELO_MARKETING, r.usage);
  await sb.from('piezas_marketing').insert({ negocio_id: negocioId, tipo, tema: tema || t.nombre, contenido, costo_usd: costo });
  return contenido;
}
