// Descargas de enlaces que pega el usuario (base de conocimiento) sin abrir la red interna (SSRF).
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/** true si la IP es privada, local, de enlace local, de metadatos de la nube o reservada. */
export function ipPrivada(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === '::' || x === '::1') return true;
    const mapeada = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapeada) return ipPrivada(mapeada[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x) || x.startsWith('64:ff9b:') || x.startsWith('2001:db8');
  }
  return true; // lo que no es IP no se acepta
}

/** Revisa que el enlace sea http(s) público: sin usuario, sin puertos raros y que su dominio no apunte a la red interna. */
export async function enlacePublico(texto: string): Promise<URL | null> {
  let u: URL;
  try { u = new URL(texto); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  if (u.port && !['80', '443'].includes(u.port)) return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return null;
  const ips = isIP(host) ? [host] : await lookup(host, { all: true }).then((r) => r.map((x) => x.address)).catch(() => []);
  if (!ips.length || ips.some(ipPrivada)) return null;
  return u;
}

/** Baja el texto de un enlace público: sigue hasta 3 redirecciones revisando cada una, con tiempo y tamaño máximos. */
export async function bajarTextoPublico(texto: string, { maxBytes = 5 * 1024 * 1024, segundos = 15 } = {}): Promise<string | null> {
  let actual = texto;
  for (let saltos = 0; saltos <= 3; saltos++) {
    const u = await enlacePublico(actual);
    if (!u) return null;
    const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': 'NBC-Agente/1.0' }, signal: AbortSignal.timeout(segundos * 1000) }).catch(() => null);
    if (!r) return null;
    if (r.status >= 300 && r.status < 400) {
      const destino = r.headers.get('location');
      if (!destino) return null;
      actual = new URL(destino, u).toString();
      continue;
    }
    if (!r.ok || !r.body) return null;
    const lector = r.body.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await lector.cancel(); break; }
      partes.push(value);
    }
    return Buffer.concat(partes).toString('utf8');
  }
  return null;
}
