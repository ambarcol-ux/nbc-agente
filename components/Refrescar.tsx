'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Vuelve a pedir los datos cada cierto tiempo (tablero en tiempo real). */
export default function Refrescar({ segundos = 60 }: { segundos?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => router.refresh(), segundos * 1000); return () => clearInterval(t); }, [router, segundos]);
  return null;
}
