/**
 * Camada de autenticação e autorização.
 * Toda Server Action e página protegida deve passar por aqui.
 */

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export type Papel = 'master' | 'admin' | 'financeiro' | 'atendimento' | 'mecanico';

export const PAPEIS: Papel[] = ['master', 'admin', 'financeiro', 'atendimento', 'mecanico'];

/** Quem pode ver dados financeiros e comissões */
export const PAPEIS_FINANCEIRO: Papel[] = ['master', 'admin', 'financeiro'];

/** Quem pode gerenciar cadastros e configurações */
export const PAPEIS_GESTAO: Papel[] = ['master', 'admin'];

/** Quem pode abrir e editar OS */
export const PAPEIS_OPERACIONAL: Papel[] = ['master', 'admin', 'atendimento', 'mecanico'];

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Component – ignore
          }
        },
      },
    }
  );
}

export type Ctx = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  membro: {
    empresa_id: string;
    papel: Papel;
    nome?: string;
    empresas?: { nome: string; marca?: any };
  };
};

/**
 * Contexto autenticado. Redireciona se não logado ou se MFA pendente.
 * Use em Server Components e Server Actions.
 */
export async function requireAuth(): Promise<Ctx> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  // MFA
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
    redirect('/login/mfa');
  }

  const { data: membro } = await supabase
    .from('membros')
    .select('empresa_id, papel, nome, empresas(nome, marca)')
    .eq('user_id', user.id)
    .eq('ativo', true)
    .limit(1)
    .maybeSingle();

  if (!membro) {
    // Usuário autenticado mas sem oficina – o layout de (app) trata o onboarding
    redirect('/');
  }

  return {
    supabase,
    user: { id: user.id, email: user.email },
    membro: membro as Ctx['membro'],
  };
}

/**
 * Exige um ou mais papéis. Lança erro se o usuário não tiver permissão.
 */
export async function requirePapel(...papeis: Papel[]): Promise<Ctx> {
  const ctx = await requireAuth();
  if (!papeis.includes(ctx.membro.papel)) {
    throw new Error(`Permissão negada. Papel necessário: ${papeis.join(' | ')}. Seu papel: ${ctx.membro.papel}`);
  }
  return ctx;
}

/**
 * Helper para Server Actions: retorna contexto ou objeto de erro tipado.
 */
export async function getAuthOrError(...papeis?: Papel[]) {
  try {
    if (papeis && papeis.length > 0) {
      return { ok: true as const, ctx: await requirePapel(...papeis) };
    }
    return { ok: true as const, ctx: await requireAuth() };
  } catch (e: any) {
    return { ok: false as const, error: e.message || 'Não autorizado' };
  }
}
