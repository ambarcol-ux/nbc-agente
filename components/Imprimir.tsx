'use client';
/** Botón para imprimir o guardar como PDF (el navegador ofrece "Guardar como PDF"). */
export default function Imprimir({ texto = 'Imprimir' }: { texto?: string }) {
  return <button type="button" onClick={() => window.print()} className="no-print boton boton-linea text-sm">{texto}</button>;
}
