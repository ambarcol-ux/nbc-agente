'use client';
import Link from 'next/link';
import { useState } from 'react';
import { navegador } from '@/lib/navegador';

export default function Cuenta() {
  const [clave, setClave] = useState('');
  const [otra, setOtra] = useState('');
  const [estado, setEstado] = useState<'' | 'guardando' | 'listo'>('');
  const [error, setError] = useState('');
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (clave !== otra) return setError('Las dos contraseñas no son iguales.');
    setError(''); setEstado('guardando');
    const { error: err } = await navegador().auth.updateUser({ password: clave });
    if (!err) { setClave(''); setOtra(''); return setEstado('listo'); }
    setEstado('');
    setError(err.code === 'same_password' ? 'Esa ya es tu contraseña. Escribe una distinta.' : err.code === 'reauthentication_needed' ? 'Por seguridad, sal y vuelve a entrar antes de cambiarla.' : 'No se pudo cambiar. Prueba con una contraseña más larga.');
  }
  return (
    <main className="grid min-h-screen place-items-center px-5">
      <form onSubmit={guardar} className="tarjeta w-full max-w-sm p-8">
        <h1 className="text-3xl">Cambia tu contraseña</h1>
        <label className="mt-6 block"><span className="etiqueta">Contraseña nueva (mínimo 10 caracteres)</span><input className="campo mt-1" type="password" autoComplete="new-password" required minLength={10} value={clave} onChange={(e) => setClave(e.target.value)} /></label>
        <label className="mt-3 block"><span className="etiqueta">Repítela</span><input className="campo mt-1" type="password" autoComplete="new-password" required minLength={10} value={otra} onChange={(e) => setOtra(e.target.value)} /></label>
        <button className="boton boton-primario mt-4 w-full" disabled={estado === 'guardando'}>{estado === 'guardando' ? 'Guardando…' : 'Guardar contraseña'}</button>
        <p role="status" className="mt-4 text-sm">{error ? <span className="text-red-400">{error}</span> : estado === 'listo' ? 'Contraseña cambiada.' : ''}</p>
        <Link href="/panel" className="mt-2 inline-block text-sm underline">Volver al panel</Link>
      </form>
    </main>
  );
}
