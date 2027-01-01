import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/auth';
import { sb } from '@/lib/supabase';
import { hojeISO, somaDias } from '@/lib/tempo';
import { StatusPill } from '@/components/ui';

async function criarOficina(fd: FormData) {
  'use server';
  const s = await sb();
  const { error } = await s.rpc('criar_empresa', { nome: String(fd.get('nome')) });
  if (error) throw new Error(error.message);
  redirect('/');
}

async function sair() {
  'use server';
  const s = await sb();
  await s.auth.signOut();
  redirect('/login');
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
    redirect('/login/mfa');
  }

  const { data: m } = await supabase
    .from('membros')
    .select('empresa_id, papel, nome, empresas(nome, marca)')
    .eq('user_id', user.id)
    .eq('ativo', true)
    .limit(1)
    .maybeSingle();

  if (!m) {
    return (
      <main className="wrap">
        <h2 style={{ marginTop: '2rem' }}>Criar sua oficina</h2>
        <p className="muted">Você será o master. Depois você cadastra a equipe e os mecânicos.</p>
        <form action={criarOficina} className="card" style={{ marginTop: '1rem' }}>
          <input name="nome" placeholder="Nome da oficina" required autoFocus />
          <button type="submit" className="btn" style={{ marginTop: '0.5rem' }}>
            Criar oficina
          </button>
        </form>
      </main>
    );
  }

  const papel = m.papel as string;
  const tem = (...roles: string[]) => roles.includes(papel);
  const empresa = (m as any).empresas;
  const cor = empresa?.marca?.cor ?? '#f97316';

  let avisoContas = 0;
  let isSegunda = false;
  if (tem('master', 'admin', 'financeiro')) {
    const hoje = hojeISO();
    const { data: emp } = await supabase.from('empresas').select('alerta_dias').eq('id', m.empresa_id).single();
    const { count } = await supabase
      .from('contas_pagar')
      .select('id', { count: 'exact', head: true })
      .is('pago_em', null)
      .lte('vencimento', somaDias(hoje, emp?.alerta_dias ?? 3));
    avisoContas = count ?? 0;
    isSegunda = new Date(hoje + 'T12:00:00Z').getUTCDay() === 1;
  }

  const navItems = [
    { href: '/', label: 'Atendimento', roles: ['master', 'admin', 'atendimento'] },
    { href: '/agenda', label: 'Agenda', roles: ['master', 'admin', 'atendimento', 'mecanico'] },
    { href: '/mecanico', label: 'Mecânico', roles: ['master', 'admin', 'mecanico', 'atendimento'] },
    { href: '/estoque', label: 'Estoque', roles: ['master', 'admin', 'atendimento', 'mecanico', 'financeiro'] },
    { href: '/crm', label: 'CRM', roles: ['master', 'admin', 'atendimento'] },
    { href: '/ia', label: 'IA', roles: ['master', 'admin', 'atendimento', 'financeiro'] },
    { href: '/financeiro', label: 'Financeiro', roles: ['master', 'admin', 'financeiro'] },
    { href: '/contas', label: 'Contas', roles: ['master', 'admin', 'financeiro'] },
    { href: '/contabilidade', label: 'Contabilidade', roles: ['master', 'admin', 'financeiro'] },
    { href: '/importacao', label: 'Importação', roles: ['master', 'admin'] },
    { href: '/open-finance', label: 'Open Finance', roles: ['master', 'admin', 'financeiro'] },
    { href: '/cadastros', label: 'Cadastros', roles: ['master', 'admin'] },
    { href: '/seguranca', label: 'Segurança', roles: ['master', 'admin', 'financeiro', 'atendimento', 'mecanico'] },
  ].filter((item) => tem(...item.roles));

  return (
    <div style={{ ['--brand' as any]: cor, minHeight: '100dvh' }}>
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'hsl(var(--topbar))',
          borderBottom: '1px solid hsl(var(--border))',
          padding: '0.65rem 1rem 0.5rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            maxWidth: '48rem',
            margin: '0 auto',
          }}
        >
          <b style={{ flex: 1, fontSize: '1.05rem', fontWeight: 800 }}>{empresa?.nome ?? 'Oficina'}</b>
          <StatusPill status="info">{papel}</StatusPill>
          <form action={sair}>
            <button type="submit" className="btn btn-ghost btn-sm">
              Sair
            </button>
          </form>
        </div>
        <nav
          aria-label="Principal"
          style={{
            display: 'flex',
            gap: '0.4rem',
            overflowX: 'auto',
            maxWidth: '48rem',
            margin: '0.5rem auto 0',
            paddingBottom: '0.15rem',
          }}
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                flex: 'none',
                border: '1px solid hsl(var(--border))',
                padding: '0.4rem 0.85rem',
                borderRadius: '9999px',
                fontWeight: 600,
                fontSize: '0.8125rem',
                whiteSpace: 'nowrap',
              }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="wrap">
        {aal?.currentLevel === 'aal1' && tem('master', 'admin', 'financeiro') && (
          <div className="card tag" style={{ marginBottom: '0.75rem' }}>
            <b>Proteja sua conta.</b>{' '}
            <Link href="/seguranca" style={{ textDecoration: 'underline' }}>
              Ative a verificação em duas etapas
            </Link>
            .
          </div>
        )}
        {avisoContas > 0 && (
          <div className="card tag" style={{ marginBottom: '0.75rem' }}>
            <b>
              {isSegunda ? 'Segunda-feira: ' : ''}
              {avisoContas} conta(s) vencida(s) ou perto do vencimento.
            </b>{' '}
            <Link href="/contas" style={{ textDecoration: 'underline' }}>
              Ver contas a pagar
            </Link>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
