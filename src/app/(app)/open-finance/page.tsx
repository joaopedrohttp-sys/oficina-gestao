import { revalidatePath } from 'next/cache';
import { exigir } from '@/lib/supabase';

const INSTITUICOES = [
  'Banco do Brasil',
  'Bradesco',
  'Itaú',
  'Santander',
  'Caixa',
  'Nubank',
  'Inter',
  'C6 Bank',
  'BTG Pactual',
  'Sicredi',
  'Sicoob',
  'Outra',
];

async function solicitar(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const instituicao = String(fd.get('instituicao') || '').trim();
  if (!instituicao) throw new Error('Selecione a instituição');
  const { error } = await s.from('open_finance_solicitacoes').insert({
    empresa_id: m.empresa_id,
    instituicao,
    instituicao_codigo: String(fd.get('codigo') || '') || null,
    contato_email: String(fd.get('email') || '') || null,
    obs: String(fd.get('obs') || '') || null,
    status: 'solicitado',
  });
  if (error) throw new Error(error.message);
  revalidatePath('/open-finance');
}

async function atualizarStatus(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin');
  const status = String(fd.get('status'));
  const { error } = await s
    .from('open_finance_solicitacoes')
    .update({ status, atualizado_em: new Date().toISOString(), obs: String(fd.get('obs') || '') || undefined })
    .eq('id', fd.get('id'));
  if (error) throw new Error(error.message);
  revalidatePath('/open-finance');
}

export default async function OpenFinancePage() {
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const { data: sols } = await s
    .from('open_finance_solicitacoes')
    .select('id,instituicao,instituicao_codigo,status,obs,contato_email,criado_em,atualizado_em')
    .order('criado_em', { ascending: false })
    .limit(30);

  const integrado = (sols ?? []).some((x: any) => x.status === 'integrado');

  return (
    <>
      <h2>Open Finance</h2>
      <p className="s">
        Durante a implantação, solicite a integração com a instituição financeira. O status só fica{' '}
        <b>integrado</b> quando a conexão estiver concluída (não é automático nesta fase).
      </p>

      {integrado ? (
        <div className="card tag">
          <b>Integração ativa</b>
          <p className="s">Pelo menos uma instituição está com status integrado.</p>
        </div>
      ) : (
        <div className="card">
          <p className="s">Nenhuma integração concluída ainda.</p>
        </div>
      )}

      <div className="card">
        <h3>Nova solicitação</h3>
        <form action={solicitar}>
          <select name="instituicao" required defaultValue="">
            <option value="" disabled>
              Instituição
            </option>
            {INSTITUICOES.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
          <input name="codigo" placeholder="Código / ISPB (opcional)" />
          <input name="email" type="email" placeholder="E-mail para acompanhamento" />
          <input name="obs" placeholder="Observação" />
          <button className="btn" type="submit">
            Solicitar integração
          </button>
        </form>
      </div>

      <h3>Solicitações</h3>
      {(sols ?? []).length === 0 && <p className="s">Nenhuma solicitação.</p>}
      {(sols ?? []).map((x: any) => (
        <div key={x.id} className="card">
          <div className="row">
            <div className="sp">
              <b>{x.instituicao}</b>
              <div className="s">
                {x.instituicao_codigo || ''} · {x.contato_email || ''} · {x.criado_em}
              </div>
              {x.obs && <div className="s">{x.obs}</div>}
            </div>
            <span className={'pill' + (x.status === 'integrado' ? ' ok' : x.status === 'recusado' ? ' warn' : '')}>
              {x.status}
            </span>
          </div>
          {m.papel === 'master' || m.papel === 'admin' ? (
            <form action={atualizarStatus} className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <input type="hidden" name="id" value={x.id} />
              <select name="status" defaultValue={x.status}>
                {['solicitado', 'em_analise', 'aguardando_cliente', 'integrado', 'recusado', 'cancelado'].map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input name="obs" placeholder="Obs status" defaultValue={x.obs || ''} />
              <button className="btn sm" type="submit">
                Atualizar status
              </button>
            </form>
          ) : null}
        </div>
      ))}
    </>
  );
}
