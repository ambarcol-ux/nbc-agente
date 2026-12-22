// Marca de la plataforma. Se elige con NEXT_PUBLIC_MARCA (tuchat o nbc); sin la variable, TuChat.
// Cambiarla en Vercel y volver a publicar basta para volver a NBC: no hay que tocar código ni la base de datos.

type Colores = { primario: string; oscuro: string; suave: string };
export type InfoMarca = {
  /** Nombre completo, para títulos y logos */
  nombre: string;
  /** Nombre corto, para frases ("pide a … que te invite") e iniciales */
  corto: string;
  colores: Colores;
  /** Logos con el nombre incluido, para fondo claro y oscuro. Sin logo se muestran las iniciales y el nombre */
  logo: { claro: string; oscuro: string } | null;
  iconos: { icon: string | { url: string; type?: string; sizes?: string }[]; apple?: string };
  /** Cómo se nombra ante el público la forma de vender del agente */
  textos: { entrenado: string; entrenada: string; metodologia: string; guiones: string; menuMetodologia: string };
};

export const MARCAS = {
  tuchat: {
    nombre: 'TuChat', corto: 'TuChat',
    colores: { primario: '#2B4BFF', oscuro: '#1E37CC', suave: '#E9EDFF' },
    logo: { claro: '/marca/tuchat/logo-color.svg', oscuro: '/marca/tuchat/logo-fondo-oscuro.svg' },
    iconos: { icon: [{ url: '/marca/tuchat/icono-app.svg', type: 'image/svg+xml' }, { url: '/marca/tuchat/icono-app-32.png', type: 'image/png', sizes: '32x32' }], apple: '/marca/tuchat/icono-app-192.png' },
    textos: { entrenado: 'entrenado para vender', entrenada: 'entrenada para vender', metodologia: 'la metodología de ventas', guiones: 'nuestros guiones de venta', menuMetodologia: 'Metodología de ventas' },
  },
  nbc: {
    nombre: 'Neuro Business Center', corto: 'NBC',
    colores: { primario: '#5B4BDB', oscuro: '#4535C2', suave: '#EEECFC' },
    logo: null,
    iconos: { icon: '/marca/nbc/favicon.ico' },
    textos: { entrenado: 'entrenado en neuroventas', entrenada: 'entrenada en neuroventas', metodologia: 'la metodología de neuroventas', guiones: 'los guiones de neuroventas de NBC', menuMetodologia: 'Neuroventas' },
  },
} satisfies Record<string, InfoMarca>;

export const marcaPorClave = (clave?: string): InfoMarca => MARCAS[(clave ?? '').trim().toLowerCase() as keyof typeof MARCAS] ?? MARCAS.tuchat;
export const MARCA: InfoMarca = marcaPorClave(process.env.NEXT_PUBLIC_MARCA);

/** Variables CSS con los colores de una marca. */
export const estiloMarca = (c: { primario: string; oscuro: string; suave?: string }) =>
  ({ '--primario': c.primario, '--primario-oscuro': c.oscuro, ...(c.suave ? { '--primario-suave': c.suave, '--crema': c.suave } : {}) }) as React.CSSProperties;

type Agencia = { nombre: string; logo_url: string | null; color_primario: string; color_secundario: string };

/**
 * Marca que ve el cliente en su panel. Si la agencia conserva el nombre o los colores de una marca de la
 * plataforma, manda la marca activa; lo que se haya personalizado en "Marca blanca" se respeta.
 */
export function marcaDeAgencia(ag: Agencia | null | undefined, marca: InfoMarca = MARCA) {
  const todas = Object.values(MARCAS), igual = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const nombrePropio = !!ag && !todas.some((m) => igual(m.nombre, ag.nombre.trim()));
  const coloresPropios = !!ag && !todas.some((m) => igual(m.colores.primario, ag.color_primario) && igual(m.colores.oscuro, ag.color_secundario));
  return {
    nombre: nombrePropio ? ag.nombre : marca.nombre,
    /** Logo propio de la agencia (solo la imagen, sin el nombre) */
    logoPropio: ag?.logo_url ?? null,
    /** Logo de la plataforma con el nombre incluido; solo si la agencia no puso nombre ni logo */
    logo: nombrePropio || ag?.logo_url ? null : marca.logo,
    colores: coloresPropios ? { primario: ag.color_primario, oscuro: ag.color_secundario } : marca.colores,
  };
}
