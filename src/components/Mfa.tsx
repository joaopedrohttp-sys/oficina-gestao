'use client';
import { createBrowserClient } from '@supabase/ssr';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const cli = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

// modo "setup": ativa o app autenticador. modo "login": pede o código a cada acesso.
export default function Mfa({ modo }: { modo: 'setup' | 'login' }) {
  const [qr, setQr] = useState('');
  const [segredo, setSegredo] = useState('');
  const [fid, setFid] = useState('');
  const [cod, setCod] = useState('');
  const [msg, setMsg] = useState('');
  const r = useRouter();

  async function iniciar() {
    const { data, error } = await cli().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Celular ' + Date.now() });
    if (error) return setMsg(error.message);
    setQr(data.totp.qr_code); setSegredo(data.totp.secret); setFid(data.id);
  }
  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    const c = cli();
    let id = fid;
    if (modo === 'login') {
      const { data } = await c.auth.mfa.listFactors();
      id = data?.totp?.find((f: any) => f.status === 'verified')?.id ?? '';
    }
    const { error } = await c.auth.mfa.challengeAndVerify({ factorId: id, code: cod.trim() });
    if (error) return setMsg('Código inválido ou vencido. Digite o código atual do aplicativo.');
    r.push(modo === 'login' ? '/' : '/seguranca'); r.refresh();
  }
  const campo = (
    <form onSubmit={confirmar}>
      <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} placeholder="Código de 6 dígitos" value={cod} onChange={(e) => setCod(e.target.value)} required />
      <button className="btn">{modo === 'login' ? 'Entrar' : 'Confirmar e ativar'}</button>
    </form>
  );
  return (
    <div className="card">
      {modo === 'setup' && !qr && <button className="btn" onClick={iniciar}>Ativar verificação em duas etapas</button>}
      {modo === 'setup' && qr && (
        <>
          <p className="s">1. No celular, abra um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou Authy) e leia o QR code.</p>
          <img src={qr} alt="QR code para o aplicativo autenticador" width={200} height={200} />
          <p className="s">Se não conseguir ler, digite este código no aplicativo: <b>{segredo}</b></p>
          <p className="s">2. Digite o código que o aplicativo mostrar.</p>
          {campo}
        </>
      )}
      {modo === 'login' && <><p className="s">Digite o código do seu aplicativo autenticador.</p>{campo}</>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </div>
  );
}
