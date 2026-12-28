import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

// Re-export da nova camada de auth (migração gradual)
export { createClient, requireAuth, requirePapel, getAuthOrError } from './auth';
export type { Papel, Ctx } from './auth';

export async function sb() {
  const c = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => c.getAll(),
      setAll: (l) => {
        try {
          l.forEach(({ name, value, options }) => c.set(name, value, options));
        } catch {}
      },
    },
  });
}

/** @deprecated Preferir requireAuth() de @/lib/auth */
export async function ctx() {
  const s = await sb();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  const { data: aal } = await s.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') redirect('/login/mfa');
  const { data: m } = await s
    .from('membros')
    .select('empresa_id,papel,empresas(nome,marca)')
    .eq('user_id', user.id)
    .eq('ativo', true)
    .limit(1)
    .maybeSingle();
  return { s, user, m: m as any, mfa: aal?.nextLevel };
}

/** @deprecated Preferir requirePapel() de @/lib/auth */
export async function exigir(...papeis: string[]) {
  const c = await ctx();
  if (!c.m || !papeis.includes(c.m.papel)) throw new Error('Sem permissão para esta ação.');
  return c;
}

export const brl = (n: number) =>
  'R$ ' + Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function detectar(q: string) {
  q = q.trim();
  if (!q) return '';
  const d = q.replace(/\D/g, '');
  if (/^[A-Za-z]{3}\d[A-Za-z0-9]\d{2}$/.test(q) || /^[A-Za-z]{2}\d{3}[A-Za-z]{2}$/.test(q)) return 'placa';
  if (/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(q)) return 'data';
  if (q[0] === '+') return 'telefone';
  if (d.length === 11) return 'CPF';
  if (d && !/[a-z]/i.test(q)) return 'documento ou telefone';
  return 'nome';
}
