import { redirect } from 'next/navigation';
import { sb } from '@/lib/supabase';

async function entrar(fd: FormData) {
  'use server';
  const s = await sb();
  const { error } = await s.auth.signInWithPassword({ email: String(fd.get('email')), password: String(fd.get('senha')) });
  if (error) redirect('/login?erro=' + encodeURIComponent('E-mail ou senha incorretos.'));
  redirect('/');
}
async function criarConta(fd: FormData) {
  'use server';
  const s = await sb();
  const { error } = await s.auth.signUp({ email: String(fd.get('email')), password: String(fd.get('senha')) });
  if (error) redirect('/login?erro=' + encodeURIComponent(error.message));
  redirect('/');
}

export default async function Login({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <main className="wrap">
      <h2>Entrar</h2>
      <p className="s">Acesse com o e-mail da sua oficina.</p>
      {erro && <p className="err" role="alert">{erro}</p>}
      <form className="card">
        <input name="email" type="email" placeholder="E-mail" autoComplete="email" required />
        <input name="senha" type="password" placeholder="Senha (mínimo 8 caracteres)" minLength={8} autoComplete="current-password" required />
        <button className="btn" formAction={entrar}>Entrar</button>
        <p className="s" style={{ marginTop: 10 }}>Primeiro acesso do master da oficina?</p>
        <button className="btn g" formAction={criarConta}>Criar conta</button>
      </form>
    </main>
  );
}
