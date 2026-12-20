// Código QR como imagen (para la llegada a la cita y el portal de aliados).
import QRCode from 'qrcode';

export const qr = (texto: string) => QRCode.toDataURL(texto, { margin: 1, width: 260, color: { dark: '#1E1B4B', light: '#FFFFFF' } });

/** Número de celular colombiano en formato de WhatsApp (57 + 10 dígitos). */
export function celular(t: string) {
  const d = t.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('3')) return `57${d}`;
  return d.length >= 11 ? d : null;
}
