import { revalidatePath } from 'next/cache';
import { exigir, brl } from '@/lib/supabase';

async function criarPacote(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const comp = String(fd.get('competencia') || ''); // YYYY-MM
  const [y, mo] = comp.split('-').map(Number);
  if (!y || !mo) throw new Error('Competência inválida');
  const ini = `${y}-${String(mo).padStart(2, '0')}-01`;
  const last = new Date(y, mo, 0).getDate();
  const fim = `${y}-${String(mo).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
  const { error } = await s.from('pacotes_contabilidade').insert({
    empresa_id: m.empresa_id,
    ini,
    fim,
    status: 'rascunho',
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
    .select('id,ini,fim,status,liberado_em,criado_em')
    .order('ini', { ascending: false })
    .limit(24);

  const agora = new Date();
  const iniMes = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-01`;
  const { data: osPagas } = await s
    .from('ordens')
    .select('id,paga_em')
    .not('paga_em', 'is', null)
    .gte('paga_em', iniMes);
  const ids = (osPagas ?? []).map((o: any) => o.id);
  let faturado = 0;
  if (ids.length) {
    const { data: itens } = await s.from('ordem_itens').select('preco').in('ordem_id', ids);
    faturado = (itens ?? []).reduce((a: number, i: any) => a + Number(i.preco || 0), 0);
  }

  return (
    <>
      <h2>Contabilidade</h2>
      <p className="s">Pacotes por competência para envio ao contador.</p>

      <div className="card">
        <h3>Resumo do mês (OS pagas)</h3>
        <div className="tot">
          <span>Itens faturados desde {iniMes}</span>
          <span>{brl(faturado)}</span>
        </div>
        <p className="s">{(osPagas ?? []).length} OS pagas no período.</p>
      </div>

      <div className="card">
        <h3>Novo pacote</h3>
        <form action={criarPacote}>
          <input name="competencia" type="month" required />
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
              <b>
                {p.ini} → {p.fim}
              </b>
              <div className="s">
                {p.status} {p.liberado_em ? `· liberado ${p.liberado_em}` : ''}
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
