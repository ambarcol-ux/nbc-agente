'use client';

/** Botón de formulario que pide confirmación antes de enviar. */
export default function BotonConfirmar({ pregunta, className, children }: { pregunta: string; className?: string; children: React.ReactNode }) {
  return <button className={className} onClick={(e) => { if (!window.confirm(pregunta)) e.preventDefault(); }}>{children}</button>;
}
