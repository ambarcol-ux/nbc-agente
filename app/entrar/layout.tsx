import { connection } from 'next/server';

// Se genera en cada visita para que sus scripts lleven el nonce de la CSP (proxy.ts)
export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
