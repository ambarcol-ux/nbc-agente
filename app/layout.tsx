import type { Metadata } from 'next';
import { Cormorant_Garamond, Inter } from 'next/font/google';
import './globals.css';

const titulos = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600'], style: ['normal', 'italic'], variable: '--font-titulos' });
const cuerpo = Inter({ subsets: ['latin'], variable: '--font-cuerpo' });

export const metadata: Metadata = {
  title: 'Neuro Business Center · Agente de ventas por WhatsApp',
  description: 'Un agente de inteligencia artificial en WhatsApp entrenado en neuroventas. Responde en segundos, vende y mide.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CO" className={`${titulos.variable} ${cuerpo.variable}`}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
