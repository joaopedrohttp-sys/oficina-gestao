import Mfa from '@/components/Mfa';

export default function LoginMfa() {
  return (
    <main className="wrap">
      <h2>Verificação em duas etapas</h2>
      <Mfa modo="login" />
    </main>
  );
}
