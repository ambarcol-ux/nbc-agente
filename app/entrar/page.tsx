'use client';
import { useState } from 'react';
import { navegador } from '@/lib/navegador';

export default function Entrar() {
  const [correo, setCorreo] = useState('');
  const [estado, setEstado] = useState<'' | 'enviando' | 'enviado' | 'error'>('');
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEstado('enviando');
    const { error } = await navegador().auth.signInWithOtp({ email: correo, options: { emailRedirectTo: `${location.origin}/auth/callback`, shouldCreateUser: false } });
    setEstado(error ? 'error' : 'enviado');
  }
  return (
    <main className="grid min-h-screen place-items-center px-5">
      <form onSubmit={enviar} className="tarjeta w-full max-w-sm p-8">
        <h1 className="text-3xl">Entra a tu panel</h1>
        <p className="mt-2 text-sm text-suave">Te enviamos un enlace a tu correo. Sin contraseñas.</p>
        <input className="campo mt-6" type="email" required placeholder="tucorreo@negocio.com" value={correo} onChange={(e) => setCorreo(e.target.value)} />
        <button className="boton boton-primario mt-4 w-full" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar enlace'}</button>
        {estado === 'enviado' && <p className="mt-4 text-sm text-primario-oscuro">Listo. Revisa tu correo y abre el enlace.</p>}
        {estado === 'error' && <p className="mt-4 text-sm text-red-400">No pudimos enviar el enlace. Revisa el correo; si aún no tienes cuenta, pide a NBC que te invite.</p>}
      </form>
    </main>
  );
}
