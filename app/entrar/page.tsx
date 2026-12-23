'use client';
import Logo from '@/components/Logo';
import { MARCA } from '@/lib/marca';
import { useState } from 'react';
import { navegador } from '@/lib/navegador';

export default function Entrar() {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [estado, setEstado] = useState<'' | 'entrando' | 'enviando' | 'enviado' | 'error' | 'error-clave'>('');
  const ocupado = estado === 'entrando' || estado === 'enviando';
  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEstado('entrando');
    const { error } = await navegador().auth.signInWithPassword({ email: correo.trim(), password: clave });
    if (error) setEstado('error-clave'); else location.assign('/panel');
  }
  async function enlace(e: React.MouseEvent<HTMLButtonElement>) {
    if (!e.currentTarget.form?.correo.reportValidity()) return;
    setEstado('enviando');
    const { error } = await navegador().auth.signInWithOtp({ email: correo.trim(), options: { emailRedirectTo: `${location.origin}/auth/callback`, shouldCreateUser: false } });
    setEstado(error ? 'error' : 'enviado');
  }
  return (
    <main className="grid min-h-screen place-items-center px-5">
      <form onSubmit={entrar} className="tarjeta w-full max-w-sm p-8">
        <Logo className="mb-6 h-10" />
        <h1 className="text-3xl">Entra a tu panel</h1>
        <label className="mt-6 block"><span className="etiqueta">Usuario (tu correo)</span><input name="correo" className="campo mt-1" type="email" autoComplete="username" required placeholder="tucorreo@negocio.com" value={correo} onChange={(e) => setCorreo(e.target.value)} /></label>
        <label className="mt-3 block"><span className="etiqueta">Contraseña</span><input name="clave" className="campo mt-1" type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} /></label>
        <button className="boton boton-primario mt-4 w-full" disabled={ocupado}>{estado === 'entrando' ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" onClick={enlace} className="mt-3 w-full text-sm text-suave underline" disabled={ocupado}>{estado === 'enviando' ? 'Enviando…' : 'Olvidé mi contraseña: envíenme un enlace'}</button>
        <div role="status">
          {estado === 'enviado' && <p className="mt-4 text-sm text-primario-oscuro">Listo. Revisa tu correo y abre el enlace. Al entrar puedes cambiar tu contraseña tocando tus iniciales.</p>}
          {estado === 'error-clave' && <p className="mt-4 text-sm text-red-400">El correo o la contraseña no coinciden.</p>}
          {estado === 'error' && <p className="mt-4 text-sm text-red-400">No pudimos enviar el enlace. Revisa el correo; si aún no tienes cuenta, pide a {MARCA.corto} que te invite.</p>}
        </div>
      </form>
    </main>
  );
}
