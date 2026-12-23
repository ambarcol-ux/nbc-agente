import type { Metadata } from 'next';
import TextoLegal from '@/components/TextoLegal';
import { TERMINOS } from '@/lib/legal';

export const metadata: Metadata = { title: 'Términos de uso · TuChat', description: 'Términos de uso de TuChat, la plataforma para atender a tus clientes por mensajes.' };

export default function Terminos() {
  return <TextoLegal {...TERMINOS} />;
}
