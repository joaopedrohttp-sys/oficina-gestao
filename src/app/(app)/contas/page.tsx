import { revalidatePath } from 'next/cache';
import { exigir, brl } from '@/lib/supabase';
import { hojeISO } from '@/lib/tempo';

async function novaConta(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const { error } = await s.from('contas_pagar').insert({
    empresa_id: m.empresa_id,
    fornecedor: String(fd.get('fornecedor') || '').trim(),
    descricao: String(fd.get('descricao') || '').trim(),
    categoria: String(fd.get('categoria') || '') || null,
    origem: 'manual',
    valor: Number(fd.get('valor') || 0),
    vencimento: String(fd.get('vencimento')),
  });
  if (error) throw new Error(error.message);
  revalidatePath('/contas');
}

async function pagar(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin', 'financeiro');
  const { error } = await s.rpc('pagar_conta', {
    conta: fd.get('id'),
    data: String(fd.get('data') || hojeISO()),
  });
  if (error) throw new Error(error.message);
  revalidatePath('/contas');
}

export default async function Contas() {
  const { s } = await exigir('master', 'admin', 'financeiro');
  const hoje = hojeISO();
  const { data: abertas } = await s
    .from('contas_pagar')
    .select('id,fornecedor,descricao,categoria,valor,vencimento,pago_em,origem')
    .is('pago_em', null)
    .order('vencimento')
    .limit(100);
  const { data: pagas } = await s
    .from('contas_pagar')
    .select('id,fornecedor,descricao,valor,vencimento,pago_em')
    .not('pago_em', 'is', null)
    .order('pago_em', { ascending: false })
    .limit(20);

  const vencidas = (abertas ?? []).filter((c: any) => c.vencimento < hoje);
  const aVencer = (abertas ?? []).filter((c: any) => c.vencimento >= hoje);

  return (
    <>
      <h2>Contas a pagar</h2>
      <p className="s">Contas manuais e geradas por notas de entrada.</p>

      <div className="card">
        <h3>Nova conta</h3>
        <form action={novaConta}>
          <input name="fornecedor" placeholder="Fornecedor" required />
          <input name="descricao" placeholder="Descrição" required />
          <input name="categoria" placeholder="Categoria" />
          <div className="grid3">
            <input name="valor" type="number" step="0.01" placeholder="Valor" required />
            <input name="vencimento" type="date" required />
          </div>
          <button className="btn" type="submit">
            Lançar
          </button>
        </form>
      </div>

      <h3>Vencidas ({vencidas.length})</h3>
      {vencidas.length === 0 && <p className="s">Nenhuma vencida.</p>}
      {vencidas.map((c: any) => (
        <div key={c.id} className="card tag">
          <div className="row">
            <div className="sp">
              <b>
                {c.fornecedor} · {brl(c.valor)}
              </b>
              <div className="s">
                {c.descricao} · venceu {c.vencimento} · {c.origem || 'manual'}
              </div>
            </div>
            <form action={pagar}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="data" value={hoje} />
              <button className="btn sm" type="submit">
                Pagar
              </button>
            </form>
          </div>
        </div>
      ))}

      <h3>Em aberto</h3>
      {aVencer.length === 0 && <p className="s">Nenhuma conta futura.</p>}
      {aVencer.map((c: any) => (
        <div key={c.id} className="card">
          <div className="row">
            <div className="sp">
              <b>
                {c.fornecedor} · {brl(c.valor)}
              </b>
              <div className="s">
                {c.descricao} · vence {c.vencimento}
              </div>
            </div>
            <form action={pagar}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="data" value={hoje} />
              <button className="btn sm g" type="submit">
                Pagar
              </button>
            </form>
          </div>
        </div>
      ))}

      <h3>Pagas recentemente</h3>
      {(pagas ?? []).map((c: any) => (
        <div key={c.id} className="card">
          <b>
            {c.fornecedor} · {brl(c.valor)}
          </b>
          <div className="s">
            pago em {c.pago_em} · vencia {c.vencimento}
          </div>
        </div>
      ))}
    </>
  );
}
