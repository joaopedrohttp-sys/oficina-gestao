import { revalidatePath } from 'next/cache';
import { exigir, brl } from '@/lib/supabase';

async function criarPacote(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const { error } = await s.from('pacotes_contabilidade').insert({
    empresa_id: m.empresa_id,
    competencia: String(fd.get('competencia')),
    status: 'rascunho',
    obs: String(fd.get('obs') || '') || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/contabilidade');
}

async function liberar(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin', 'financeiro');
  const { error } = await s.rpc('liberar_pacote', { pacote: fd.get('id') });
  if (error) throw new Error(error.message);
  revalidatePath('/contabilidade');
}

export default async function Contabilidade() {
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const { data: pacotes } = await s
    .from('pacotes_contabilidade')
    .select('id,competencia,status,obs,liberado_em,criado_em')
    .order('competencia', { ascending: false })
    .limit(24);

  // Resumo do mês corrente para apoio
  const agora = new Date();
  const ini = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-01`;
  const { data: osPagas } = await s
    .from('ordens')
    .select('id,total,paga_em')
    .not('paga_em', 'is', null)
    .gte('paga_em', ini);
  const faturado = (osPagas ?? []).reduce((a: number, o: any) => a + Number(o.total || 0), 0);

  return (
    <>
      <h2>Contabilidade</h2>
      <p className="s">Pacotes por competência para envio ao contador. Sem documentos legais automatizados nesta versão.</p>

      <div className="card">
        <h3>Resumo do mês (OS pagas)</h3>
        <div className="tot">
          <span>Faturado desde {ini}</span>
          <span>{brl(faturado)}</span>
        </div>
        <p className="s">{(osPagas ?? []).length} OS pagas no período.</p>
      </div>

      <div className="card">
        <h3>Novo pacote</h3>
        <form action={criarPacote}>
          <input name="competencia" type="month" required />
          <input name="obs" placeholder="Observação" />
          <button className="btn" type="submit">
            Criar rascunho
          </button>
        </form>
      </div>

      <h3>Pacotes</h3>
      {(pacotes ?? []).length === 0 && <p className="s">Nenhum pacote.</p>}
      {(pacotes ?? []).map((p: any) => (
        <div key={p.id} className="card">
          <div className="row">
            <div className="sp">
              <b>Competência {p.competencia}</b>
              <div className="s">
                {p.status} {p.liberado_em ? `· liberado ${p.liberado_em}` : ''} {p.obs ? `· ${p.obs}` : ''}
              </div>
            </div>
            <span className={'pill' + (p.status === 'liberado' ? ' ok' : '')}>{p.status}</span>
            {p.status !== 'liberado' && (
              <form action={liberar}>
                <input type="hidden" name="id" value={p.id} />
                <button className="btn sm" type="submit">
                  Liberar
                </button>
              </form>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
