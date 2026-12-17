import { ctx } from '@/lib/supabase';
import Mfa from '@/components/Mfa';

export default async function Seguranca() {
  const { s } = await ctx();
  const { data } = await s.auth.mfa.listFactors();
  const ativo = (data?.totp ?? []).some((f: any) => f.status === 'verified');
  return (
    <>
      <h2>Segurança da conta</h2>
      <p className="s">A verificação em duas etapas pede um código do celular a cada acesso, além da senha.</p>
      {ativo
        ? <div className="card tag"><span className="pill ok">Ativa</span><p className="s" style={{ marginTop: 8 }}>Se perder o celular, o master do sistema precisa remover o fator no painel de acesso para você entrar de novo. Guarde essa informação.</p></div>
        : <Mfa modo="setup" />}
    </>
  );
}
