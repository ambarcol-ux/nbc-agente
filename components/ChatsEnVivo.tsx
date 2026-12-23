'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const CADA = 5_000, SI_FALLA = 30_000;

/** Pregunta cada pocos segundos si hay algo nuevo y solo entonces actualiza la pantalla. Se detiene con la pestaña oculta. */
export default function ChatsEnVivo({ consulta, huella }: { consulta: string; huella: string }) {
  const router = useRouter();
  useEffect(() => {
    let vivo = true, ocupado = false, reloj: ReturnType<typeof setTimeout> | undefined;
    const revisar = async () => {
      clearTimeout(reloj);
      if (!vivo || ocupado || document.hidden) return;
      ocupado = true;
      let espera = CADA;
      try {
        const res = await fetch(`/api/conversacion?${consulta}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
        if (!res.ok) espera = SI_FALLA;
        else if (vivo && (await res.json()).huella !== huella) router.refresh();
      } catch { espera = SI_FALLA; }
      ocupado = false;
      if (vivo) reloj = setTimeout(revisar, espera);
    };
    reloj = setTimeout(revisar, CADA);
    document.addEventListener('visibilitychange', revisar);
    window.addEventListener('online', revisar);
    return () => { vivo = false; clearTimeout(reloj); document.removeEventListener('visibilitychange', revisar); window.removeEventListener('online', revisar); };
  }, [router, consulta, huella]);
  return null;
}
