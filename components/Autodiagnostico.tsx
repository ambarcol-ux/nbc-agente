'use client';
import { useState } from 'react';

const PREGUNTAS = [
  { id: 'equipo', texto: '¿Cuántas personas trabajan en tu negocio?', opciones: ['Solo yo', '2 a 5', '6 a 50', 'Más de 50'] },
  { id: 'mensajes', texto: '¿Cuántos mensajes de clientes recibes al día?', opciones: ['Menos de 20', '20 a 60', 'Más de 60'] },
  { id: 'cierre', texto: '¿Manejas inventario o agendas citas?', opciones: ['No', 'Sí'] },
  { id: 'pauta', texto: '¿Inviertes en anuncios de Instagram o Facebook?', opciones: ['No', 'A veces', 'Cada mes'] },
];

export default function Autodiagnostico() {
  const [r, setR] = useState<Record<string, string>>({});
  const listo = PREGUNTAS.every((p) => r[p.id]);
  let plan = 'Responde', porque = 'Empiezas a responder en segundos y a guardar cada cliente en tu CRM.';
  const extras: string[] = [];
  if (r.pauta === 'Cada mes' || r.pauta === 'A veces') extras.push('Origen por anuncio y pauta');
  if (r.mensajes === 'Más de 60' || r.equipo === '2 a 5') extras.push('Remarketing', 'Alertas de cliente caliente');
  if (r.equipo === '6 a 50' || r.equipo === 'Más de 50') extras.push('Caja y finanzas', 'Personas', 'Tablero gerencial');
  if (r.cierre === 'Sí') { plan = 'Crece'; porque = 'Ya trae inventario y agenda: la IA sabe qué tienes disponible y qué horarios están libres antes de responder.'; }
  if (extras.length) porque += ` Te sirven además estos módulos: ${extras.join(', ')}.`;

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
                  className={`boton ${r[p.id] === o ? 'boton-primario' : 'boton-linea'}`}>{o}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {listo && (
        <div className="mt-8 rounded-xl bg-crema p-5 text-texto">
          <p className="text-sm uppercase tracking-wide opacity-70">Te recomendamos</p>
          <p className="font-serif text-3xl">{plan}</p>
          <p className="mt-1">{porque}</p>
          <a href={`https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_VENTAS ?? ''}?text=${encodeURIComponent(`Hola, hice el autodiagnóstico y me recomendaron el plan ${plan}.`)}`}
            className="boton mt-4 bg-primario text-white">Hablar con un asesor</a>
        </div>
      )}
    </div>
  );
}
