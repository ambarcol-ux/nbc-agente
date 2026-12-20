// Tablero gerencial: avance contra la meta del mes y semáforo por sede.
export type Semaforo = 'verde' | 'amarillo' | 'rojo' | 'sin_meta';

/** Compara lo vendido con lo que debería llevarse a esta altura del mes. Pura: se puede probar sola. */
export function semaforo(vendido: number, meta: number, diaDelMes: number, diasDelMes: number): { estado: Semaforo; avance: number; esperado: number } {
  if (!meta) return { estado: 'sin_meta', avance: 0, esperado: 0 };
  const esperado = meta * Math.min(1, diaDelMes / diasDelMes);
  const ritmo = esperado ? vendido / esperado : 0;
  return { estado: ritmo >= 1 ? 'verde' : ritmo >= 0.8 ? 'amarillo' : 'rojo', avance: Math.round((vendido / meta) * 100), esperado: Math.round(esperado) };
}

export const COLOR_SEMAFORO: Record<Semaforo, string> = { verde: 'bg-exito', amarillo: 'bg-tibio', rojo: 'bg-red-500', sin_meta: 'bg-borde' };
