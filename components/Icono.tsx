// Íconos de línea (24×24, trazo 1.8) para el menú y las tarjetas.
const P: Record<string, string> = {
  caja: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  calendario: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h3',
  contrato: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h6M9 16h3M14 18l1.5 1.5L18 16',
  factura: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  camion: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  aliados: 'M8 11l3-3 3 2 3-3 4 4-6 6-4-3-3 3-5-5zM3 9l3-3',
  produccion: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z',
  modulos: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7',
  sede: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  tablero: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  chats: 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5',
  comentarios: 'M12 20a8 8 0 1 0-7-4.1L4 20l4.1-1A8 8 0 0 0 12 20zM8.5 12h.01M12 12h.01M15.5 12h.01',
  saber: 'M12 6c-2-1.5-5-2-8-1.5V18c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5zM12 6v13.5',
  formulario: 'M7 3h10v18H7zM10 8h4M10 12h4M10 16h2',
  whatsapp: 'M5 19l1.2-3.6A7.5 7.5 0 1 1 9 18.6zM9.5 9.5c.3 2 2 3.8 4 4.2l1-1 1.7.8c-.3 1-1.2 1.6-2.2 1.5-3-.3-5.4-2.7-5.7-5.7-.1-1 .5-1.9 1.5-2.2l.8 1.7z',
  integraciones: 'M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0zM12 16v5',
  embudo: 'M3 4h18l-7 8v6l-4 2v-8z',
  campanas: 'M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 0 1 0 6',
  equipo: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 3 3 6',
  plan: 'M3 6h18v12H3zM3 10h18M7 15h3',
  pruebas: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3',
  soporte: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
  ayuda: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01',
  percha: 'M12 8.5V8a2 2 0 1 0-2-2M12 8.5l9 6.5a1.5 1.5 0 0 1-1 2.7H4A1.5 1.5 0 0 1 3 15z',
  catalogo: 'M4 5h10v14H4zM14 7l6 1.5-3 11.5-3-.8M7 15l2.5-3 2 2',
  lotes: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14M3 12l6-2 6 2 6-2',
  pos: 'M4 4h16v10H4zM8 18h8M12 14v4M7 8h4M7 11h2M15 8h2',
  clientes: 'M4 21V5a2 2 0 0 1 2-2h8l6 6v12zM14 3v6h6M8 13h8M8 17h5',
  nuevo: 'M12 5v14M5 12h14',
  neuro: 'M12 3a4 4 0 0 0-4 4 4 4 0 0 0-3 6.5A4 4 0 0 0 9 20h1V3.3M12 3a4 4 0 0 1 4 4 4 4 0 0 1 3 6.5A4 4 0 0 1 15 20h-1V3.3',
  plantillas: 'M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z',
  finanzas: 'M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3S9.5 10.5 12 11s4.5 1.3 4.5 3.5-2 3-4.5 3-4.5-1.3-4.5-3',
  videos: 'M4 6h12v12H4zM16 10l5-3v10l-5-3',
  marca: 'M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3 3h-2a2 2 0 0 0-1.5 3.3A1.6 1.6 0 0 1 12 21zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  campana: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
  salir: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  fuego: 'M12 21c-4 0-7-2.7-7-6.5 0-3 2-5 3.5-6.5.3 1.5 1 2.5 2 3 0-3 1.5-6 4-8 .5 3 4.5 5 4.5 10.5 0 4.5-3 7.5-7 7.5z',
  dinero: 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 10v.01M18 14v.01',
  grafica: 'M4 20V4M4 20h16M8 16l4-5 3 3 5-6',
  check: 'M5 12l4.5 4.5L19 7',
};

export default function Icono({ n, className = 'h-5 w-5' }: { n: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={P[n] ?? P.tablero} />
    </svg>
  );
}
