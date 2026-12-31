// Política de contenido (CSP). Las páginas dinámicas llevan un número de un solo uso (nonce) por visita, que pone proxy.ts;
// las fijas (portada, términos y privacidad) se generan una vez y no pueden llevarlo.

/** Rutas con nonce. Debe coincidir con el matcher de proxy.ts. */
export const RUTAS_NONCE = ['panel', 'admin', 'cuenta', 'entrar', 'agendar', 'aliado', 'c', 'catalogo', 'firmar', 'llegada', 'lotes', 'marcar', 'proveedor'];

export function politica(nonce?: string) {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const dev = process.env.NODE_ENV !== 'production';
  return [
    "default-src 'self'",
    // Solo scripts propios y el SDK de Meta (botones de conectar WhatsApp, Instagram y Messenger)
    `script-src 'self' ${nonce ? `'nonce-${nonce}'` : "'unsafe-inline'"}${dev ? " 'unsafe-eval'" : ''} https://connect.facebook.net`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabase} ${supabase.replace(/^https:/, 'wss:')} https://*.facebook.com https://graph.facebook.com https://connect.facebook.net`.replace(/\s+/g, ' ').trim(),
    'frame-src https://*.facebook.com https://www.youtube-nocookie.com',
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
