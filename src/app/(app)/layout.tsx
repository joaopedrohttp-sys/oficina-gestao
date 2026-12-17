import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ctx, sb } from '@/lib/supabase';

async function criarOficina(fd: FormData) {
  'use server';
  const s = await sb();
  const { error } = await s.rpc('criar_empresa', { nome: String(fd.get('nome')) });
  if (error) throw new Error(error.message);
  redirect('/');
}
async function sair() { 'use server'; const s = await sb(); await s.auth.signOut(); redirect('/login'); }

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { m, mfa } = await ctx();
  if (!m) {
    return (
      <main className="wrap">
        <h2>Criar sua oficina</h2>
        <p className="s">Você será o master. Depois você cadastra a equipe e os mecânicos.</p>
        <form action={criarOficina} className="card">
          <input name="nome" placeholder="Nome da oficina" required />
          <button className="btn">Criar oficina</button>
        </form>
      </main>
    );
  }
  const cor = m.empresas?.marca?.cor ?? '#0f5f6b';
  const p: string = m.papel;
  const tem = (...r: string[]) => r.includes(p);
  return (
    <div style={{ ['--brand' as any]: cor }}>
      <header>
        <div className="top"><b>{m.empresas?.nome}</b><span className="pill">{p}</span>
          <form action={sair}><button className="btn g sm">Sair</button></form></div>
        <nav aria-label="Principal">
          {tem('master', 'admin', 'atendimento') && <Link href="/">Atendimento</Link>}
          {tem('master', 'admin', 'atendimento', 'mecanico') && <Link href="/agenda">Agenda</Link>}
          {tem('master', 'admin', 'mecanico', 'atendimento') && <Link href="/mecanico">Mecânico</Link>}
          {tem('master', 'admin', 'financeiro') && <Link href="/financeiro">Financeiro</Link>}
          {tem('master', 'admin') && <Link href="/cadastros">Cadastros</Link>}
          <Link href="/seguranca">Segurança</Link>
        </nav>
      </header>
      <main className="wrap">
        {mfa === 'aal1' && tem('master', 'admin', 'financeiro') && (
          <div className="card tag"><b>Proteja sua conta.</b> <Link href="/seguranca">Ative a verificação em duas etapas</Link>.</div>
        )}
        {children}
      </main>
    </div>
  );
}
