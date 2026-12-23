import type { Metadata } from 'next';
import TextoLegal from '@/components/TextoLegal';
import { PRIVACIDAD } from '@/lib/legal';

export const metadata: Metadata = { title: 'Política de privacidad · TuChat', description: 'Política de privacidad de TuChat, la plataforma para atender a tus clientes por mensajes.' };

export default function Privacidad() {
  return <TextoLegal {...PRIVACIDAD} />;
}
