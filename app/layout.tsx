import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Inter } from 'next/font/google';
import './globals.css';

const titulos = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--font-titulos' });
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
