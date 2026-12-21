// Lotes y comisiones, la parte de cálculo: plan de cuotas, cartera, comisiones y periodos. Sin base de datos, se prueba sola.

export type Cuota = { numero: number; tipo: 'separacion' | 'inicial' | 'cuota'; vence: string; valor: number };
export type Liberacion = { tipo: 'proporcional' } | { tipo: 'firma' } | { tipo: 'hitos'; hitos: { pagado: number; libera: number }[] };
export type Regla = { proyecto_id: string | null; aliado_id: string | null; tipo: 'pct' | 'fijo'; valor: number | string; liberacion: Liberacion };
export type EstadoLote = 'disponible' | 'separado' | 'vendido' | 'bloqueado';

/** Fecha en Colombia de un instante (por defecto, ahora). */
export const hoyBogota = (ms = Date.now()) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10);
export const esFecha = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !isNaN(Date.parse(t)) && new Date(t).toISOString().slice(0, 10) === t;
export const sumarDias = (f: string, d: number) => new Date(Date.parse(f) + d * 864e5).toISOString().slice(0, 10);
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Suma meses sin pasarse: 31 de enero + 1 mes = 28 (o 29) de febrero. */
export function sumarMeses(f: string, m: number) {
  const [a, mes, d] = f.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, mes + m, 0)).getUTCDate();
  return new Date(Date.UTC(a, mes - 1 + m, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** Cuota fija mensual. Sin interés divide en partes iguales. */
export function valorCuota(saldo: number, n: number, interesPct: number) {
  if (n <= 0 || saldo <= 0) return 0;
  const i = interesPct / 100;
  return Math.round(i > 0 ? (saldo * i) / (1 - Math.pow(1 + i, -n)) : saldo / n);
}

export type DatosPlan = { precio: number; separacion: number; inicial: number; cuotas: number; interesPct: number; hoy: string; fechaInicial: string; primeraCuota: string };

/** Plan de pagos completo. "inicial" es la cuota inicial total e incluye la separación. La última cuota absorbe el redondeo. */
export function planCuotas(d: DatosPlan): Cuota[] {
  const { precio, separacion, cuotas: n } = d;
  if (!(precio > 0)) throw new Error('El precio debe ser mayor que cero');
  if (separacion < 0 || d.inicial < 0 || !Number.isInteger(n) || n < 0 || n > 240 || d.interesPct < 0 || d.interesPct > 5) throw new Error('Revisa los datos del plan de pagos');
  // De contado (sin cuotas) todo el valor va en la inicial
  const inicial = n === 0 ? precio : Math.max(d.inicial, separacion);
  if (inicial > precio) throw new Error('La cuota inicial no puede ser mayor que el precio');
  const plan: Cuota[] = [];
  const poner = (tipo: Cuota['tipo'], vence: string, valor: number) => { if (valor > 0) plan.push({ numero: plan.length + 1, tipo, vence, valor }); };
  poner('separacion', d.hoy, separacion);
  poner('inicial', d.fechaInicial, inicial - separacion);
  let saldo = precio - inicial;
  if (saldo > 0) {
    if (d.primeraCuota < d.fechaInicial) throw new Error('La primera cuota no puede ir antes de la cuota inicial');
    const fija = valorCuota(saldo, n, d.interesPct), i = d.interesPct / 100;
    for (let k = 0; k < n; k++) {
      const conInteres = saldo * (1 + i);
      const valor = k === n - 1 ? Math.round(conInteres) : Math.min(fija, Math.round(conInteres));
      poner('cuota', sumarMeses(d.primeraCuota, k), valor);
      saldo = conInteres - valor;
    }
  }
  return plan;
}

export type CuotaEstado<T> = T & { pagado: number; falta: number; estado: 'pagada' | 'parcial' | 'pendiente' | 'vencida' };

/** Reparte lo pagado de la cuota más vieja a la más nueva y calcula la mora. */
export function cartera<T extends { numero: number; vence: string; valor: number | string }>(cuotas: T[], pagado: number, hoy: string) {
  let resto = pagado;
  const lista = [...cuotas].sort((a, b) => a.numero - b.numero).map((c): CuotaEstado<T> => {
    const valor = Number(c.valor), ab = Math.min(valor, Math.max(0, resto));
    resto -= ab;
    const falta = valor - ab;
    return { ...c, pagado: ab, falta, estado: falta <= 0 ? 'pagada' : c.vence < hoy ? 'vencida' : ab > 0 ? 'parcial' : 'pendiente' };
  });
  const vencidas = lista.filter((c) => c.estado === 'vencida');
  const total = lista.reduce((s, c) => s + Number(c.valor), 0);
  return {
    cuotas: lista, total, pagado, saldo: Math.max(0, total - pagado),
    mora: vencidas.reduce((s, c) => s + c.falta, 0), diasMora: vencidas.length ? diasEntre(vencidas[0].vence, hoy) : 0,
    proxima: lista.find((c) => c.falta > 0) ?? null,
  };
}

/** Regla que aplica: la más específica. Sin reglas, el porcentaje que tiene el vendedor en Aliados, liberado según pague el cliente. */
export function elegirRegla(reglas: Regla[], aliadoId: string, proyectoId: string, pctAliado: number): Regla {
  const aplica = reglas.filter((r) => (!r.aliado_id || r.aliado_id === aliadoId) && (!r.proyecto_id || r.proyecto_id === proyectoId));
  const peso = (r: Regla) => (r.aliado_id ? 2 : 0) + (r.proyecto_id ? 1 : 0);
  return aplica.sort((a, b) => peso(b) - peso(a))[0] ?? { proyecto_id: null, aliado_id: aliadoId, tipo: 'pct', valor: pctAliado, liberacion: { tipo: 'proporcional' } };
}
export const valorComision = (r: Pick<Regla, 'tipo' | 'valor'>, precio: number) => Math.round(r.tipo === 'fijo' ? Number(r.valor) : (precio * Number(r.valor)) / 100);

/** Cuánto de la comisión ya se ganó, según lo que ha pagado el cliente o si firmó. */
export function liberado(valor: number, l: Liberacion, pagado: number, total: number, firmado: boolean) {
  const avance = total > 0 ? Math.min(100, (pagado / total) * 100) : 0;
  const pct = l.tipo === 'firma' ? (firmado ? 100 : 0)
    : l.tipo === 'hitos' ? l.hitos.filter((h) => avance + 1e-6 >= h.pagado).reduce((m, h) => Math.max(m, h.libera), 0)
      : avance;
  return Math.round((valor * Math.min(100, pct)) / 100);
}

/** Lee "30:50, 100:100" → al pagar el 30 % se libera el 50 %, al 100 % todo. */
export function leerHitos(t: string) {
  const hitos = t.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(\d{1,3}(?:\.\d+)?)\s*%?\s*:\s*(\d{1,3}(?:\.\d+)?)\s*%?$/);
    if (!m || Number(m[1]) > 100 || Number(m[2]) > 100) throw new Error(`No entiendo el hito "${x}". Escríbelo como 30:50`);
    return { pagado: Number(m[1]), libera: Number(m[2]) };
  }).sort((a, b) => a.pagado - b.pagado);
  if (!hitos.length) throw new Error('Escribe al menos un hito, por ejemplo 30:50, 100:100');
  if (hitos.some((h, i) => i > 0 && h.libera < hitos[i - 1].libera)) throw new Error('Cada hito debe liberar igual o más que el anterior');
  if (hitos[hitos.length - 1].libera !== 100) throw new Error('El último hito debe liberar el 100 %');
  return hitos;
}
export const textoLiberacion = (l: Liberacion) => l.tipo === 'firma' ? 'toda al firmar la promesa'
  : l.tipo === 'hitos' ? l.hitos.map((h) => `${h.libera} % al pagar el ${h.pagado} %`).join(', ') : 'a medida que el cliente paga';

/** Último corte cerrado: fin del mes anterior, o el 15 si es quincenal y ya pasó. */
export function ultimoCorte(periodicidad: 'quincenal' | 'mensual', hoy: string) {
  if (periodicidad === 'quincenal' && Number(hoy.slice(8)) > 15) return `${hoy.slice(0, 8)}15`;
  return sumarDias(`${hoy.slice(0, 8)}01`, -1);
}

/** Lee lotes pegados: "Manzana | Número o rango | Área m² | Precio". Ej: A | 1-20 | 120 | 45.000.000 */
export function leerLotes(texto: string) {
  const out: { manzana: string; numero: string; area: number; precio: number }[] = [];
  texto.split('\n').map((l) => l.trim()).filter(Boolean).forEach((l, i) => {
    const p = l.split(/[|\t]/).map((x) => x.trim());
    const area = Number((p[2] ?? '').replace(',', '.')), precio = Number((p[3] ?? '').replace(/[^\d]/g, ''));
    if (p.length < 4 || !p[1] || !(area > 0) || !(precio > 0)) throw new Error(`Revisa la línea ${i + 1}: Manzana | Número | Área | Precio`);
    const r = p[1].match(/^(\d+)\s*-\s*(\d+)$/);
    const nums = r ? Array.from({ length: Number(r[2]) - Number(r[1]) + 1 > 0 ? Math.min(501, Number(r[2]) - Number(r[1]) + 1) : 0 }, (_, k) => String(Number(r[1]) + k)) : [p[1]];
    if (!nums.length) throw new Error(`Revisa el rango de la línea ${i + 1}`);
    for (const numero of nums) out.push({ manzana: p[0].toUpperCase().slice(0, 20), numero: numero.slice(0, 20), area, precio });
  });
  if (out.length > 500) throw new Error('Carga máximo 500 lotes a la vez');
  const vistos = new Set<string>();
  for (const l of out) { const k = `${l.manzana}|${l.numero}`; if (vistos.has(k)) throw new Error(`El lote ${etiquetaLote(l)} está repetido`); vistos.add(k); }
  return out;
}
export const etiquetaLote = (l: { manzana: string; numero: string }) => (l.manzana ? `${l.manzana}-${l.numero}` : l.numero);

/** Polígono válido: de 3 a 40 puntos en porcentaje del plano. */
export function poligonoValido(p: unknown): p is [number, number][] {
  return Array.isArray(p) && p.length >= 3 && p.length <= 40 && p.every((x) => Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number' && n >= 0 && n <= 100));
}

/** Cuadrícula para los lotes que aún no se han dibujado: una fila (o varias) por manzana. */
export function cuadricula<T extends { id: string; manzana: string }>(lotes: T[]) {
  const porFila = 12, filas: T[][] = [];
  for (const m of [...new Set(lotes.map((l) => l.manzana))]) {
    const g = lotes.filter((l) => l.manzana === m);
    for (let i = 0; i < g.length; i += porFila) filas.push(g.slice(i, i + porFila));
  }
  const alto = 100 / Math.max(1, filas.length), ancho = 100 / porFila;
  const r = new Map<string, [number, number][]>();
  filas.forEach((f, y) => f.forEach((l, x) => {
    const [x1, y1, x2, y2] = [x * ancho + 0.4, y * alto + alto * 0.08, (x + 1) * ancho - 0.4, (y + 1) * alto - alto * 0.08];
    r.set(l.id, [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
  }));
  return { poligonos: r, filas: filas.length };
}

/** Promesa de compraventa. Es una base: la debe revisar el abogado del negocio antes de usarla. */
export const PROMESA_BASE = `PROMESA DE COMPRAVENTA N.º {{numero}}

Entre {{negocio}}, en adelante EL PROMITENTE VENDEDOR, y {{cliente}}, identificado(a) con documento {{documento}}, celular {{telefono}}, en adelante EL PROMITENTE COMPRADOR, se celebra esta promesa de compraventa el {{fecha}}.

Inmueble: lote {{lote}} del proyecto {{proyecto}}, ubicado en {{ubicacion}}, con un área de {{area}} m², matrícula inmobiliaria {{matricula}} y los siguientes linderos: {{linderos}}.

Precio: {{valor}}. Total a pagar según el plan: {{total}}.

Forma de pago: {{plan}}.

Escritura: las partes firmarán la escritura pública de compraventa el {{fecha_escritura}} a las 10:00 a. m. en la notaría {{notaria}}.`;
export const CLAUSULAS_PROMESA = [
  { titulo: 'Pagos', texto: 'El comprador paga las cuotas en las fechas del plan. Cada pago se abona primero a la cuota más antigua.' },
  { titulo: 'Entrega y escritura', texto: 'El lote se entrega y se escritura cuando el comprador haya pagado el total, salvo acuerdo escrito distinto.' },
  { titulo: 'Incumplimiento', texto: 'Las consecuencias del incumplimiento de cualquiera de las partes son las que ellas acuerden por escrito en esta promesa.' },
  { titulo: 'Datos personales', texto: 'El comprador autoriza el tratamiento de sus datos para cumplir este contrato y para recordarle sus pagos por WhatsApp, conforme a la Ley 1581 de 2012.' },
];

const plata = (v: number) => '$' + Math.round(v).toLocaleString('es-CO');
export function textoPlan(plan: Cuota[]) {
  const partes = plan.filter((c) => c.tipo !== 'cuota').map((c) => `${c.tipo === 'separacion' ? 'separación' : 'cuota inicial'} de ${plata(c.valor)} el ${c.vence}`);
  const q = plan.filter((c) => c.tipo === 'cuota');
  if (q.length) {
    const ultima = q[q.length - 1];
    partes.push(`${q.length} ${q.length === 1 ? 'cuota' : 'cuotas mensuales'} de ${plata(q[0].valor)} desde el ${q[0].vence}${ultima.valor !== q[0].valor ? ` (la última de ${plata(ultima.valor)})` : ''}`);
  }
  return partes.join('; ');
}
