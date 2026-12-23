import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Inter } from 'next/font/google';
import { MARCA, estiloMarca } from '@/lib/marca';
import './globals.css';

const titulos = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--font-titulos' });
const cuerpo = Inter({ subsets: ['latin'], variable: '--font-cuerpo' });

export const metadata: Metadata = {
  title: `${MARCA.nombre} · Agente de ventas por WhatsApp`,
  description: `Un agente de inteligencia artificial en WhatsApp ${MARCA.textos.entrenado}. Responde en segundos, vende y mide.`,
  icons: MARCA.iconos,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CO" className={`${titulos.variable} ${cuerpo.variable}`} style={estiloMarca(MARCA.colores)}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
