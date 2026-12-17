'use client';
import { useState } from 'react';

const PREGUNTAS = [
  { id: 'equipo', texto: '¿Cuántas personas trabajan en tu negocio?', opciones: ['Solo yo', '2 a 5', '6 a 50', 'Más de 50'] },
  { id: 'mensajes', texto: '¿Cuántos mensajes de clientes recibes al día?', opciones: ['Menos de 20', '20 a 60', 'Más de 60'] },
  { id: 'cierre', texto: '¿Necesitas agendar citas o cobrar dentro del chat?', opciones: ['No', 'Sí'] },
  { id: 'pauta', texto: '¿Inviertes en anuncios de Instagram o Facebook?', opciones: ['No', 'A veces', 'Cada mes'] },
];

export default function Autodiagnostico() {
  const [r, setR] = useState<Record<string, string>>({});
  const listo = PREGUNTAS.every((p) => r[p.id]);
  let plan = 'Responde', porque = 'Empiezas a responder en segundos y a guardar cada cliente en tu CRM.';
  if (r.equipo === 'Más de 50') { plan = 'Solución empresarial'; porque = 'Tu operación necesita inventario, facturación electrónica y CRM integrados. Te conectamos con nuestro aliado tecnológico.'; }
  else if (r.pauta === 'Cada mes' || r.equipo === '6 a 50') { plan = 'Crece'; porque = 'Ya inviertes en pauta o tienes equipo de ventas: necesitas saber qué anuncio vende y cuánto te cuesta cada venta.'; }
  else if (r.cierre === 'Sí' || r.equipo === '2 a 5' || r.mensajes === 'Más de 60') { plan = 'Vende'; porque = 'Necesitas cerrar la venta en el chat, hacer seguimiento automático y repartir clientes en tu equipo.'; }

  return (
    <div className="tarjeta p-6 md:p-8">
      <h2 className="text-3xl md:text-4xl">Autodiagnóstico: ¿qué plan necesitas?</h2>
      <p className="mt-2 text-suave">Cuatro preguntas y te decimos por dónde empezar.</p>
      <div className="mt-6 space-y-6">
        {PREGUNTAS.map((p) => (
          <div key={p.id}>
            <p className="font-medium">{p.texto}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {p.opciones.map((o) => (
                <button key={o} onClick={() => setR({ ...r, [p.id]: o })}
                  className={`boton ${r[p.id] === o ? 'boton-oro' : 'boton-linea'}`}>{o}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {listo && (
        <div className="mt-8 rounded-xl bg-crema p-5 text-[#1a1510]">
          <p className="text-sm uppercase tracking-wide opacity-70">Te recomendamos</p>
          <p className="font-serif text-3xl">{plan}</p>
          <p className="mt-1">{porque}</p>
          <a href={`https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_VENTAS ?? ''}?text=${encodeURIComponent(`Hola, hice el autodiagnóstico y me recomendaron el plan ${plan}.`)}`}
            className="boton mt-4 bg-[#1a1510] text-crema">Hablar con un asesor</a>
        </div>
      )}
    </div>
  );
}
