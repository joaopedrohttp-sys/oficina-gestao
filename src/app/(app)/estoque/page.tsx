import { revalidatePath } from 'next/cache';
import { exigir, brl } from '@/lib/supabase';
import { lerNFe } from '@/lib/nfe';

async function cadastrarPeca(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'financeiro', 'atendimento');
  const { error } = await s.from('pecas').insert({
    empresa_id: m.empresa_id,
    codigo: String(fd.get('codigo') || '').trim() || null,
    nome: String(fd.get('nome') || '').trim(),
    preco_venda: Number(fd.get('preco') || 0),
    custo_medio: Number(fd.get('custo') || 0),
    estoque_min: Number(fd.get('min') || 0),
  });
  if (error) throw new Error(error.message);
  revalidatePath('/estoque');
}

async function entradaManual(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin', 'financeiro');
  const { error } = await s.rpc('entrada_manual', {
    peca: fd.get('peca_id'),
    q: Number(fd.get('qtd') || 0),
    custo: Number(fd.get('custo') || 0),
    obs: String(fd.get('obs') || '') || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/estoque');
}

async function importarXml(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const file = fd.get('xml') as File | null;
  if (!file || !file.size) throw new Error('Selecione o XML da NF-e.');
  const xml = await file.text();
  const nota = lerNFe(xml);
  const { data: n, error } = await s
    .from('notas_entrada')
    .insert({
      empresa_id: m.empresa_id,
      chave: nota.chave || null,
      numero: nota.numero,
      serie: nota.serie,
      emissao: nota.emissao || null,
      fornecedor: nota.fornecedor,
      fornecedor_cnpj: nota.cnpj,
      total: nota.total,
      icms: nota.icms,
      ipi: nota.ipi,
      st: nota.st,
      pis: nota.pis,
      cofins: nota.cofins,
      frete: nota.frete,
      duplicatas: nota.duplicatas,
      status: 'conferir',
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  const itens = nota.itens.map((it) => ({
    nota_id: n.id,
    empresa_id: m.empresa_id,
    codigo: it.codigo,
    descricao: it.descricao,
    ncm: it.ncm,
    cfop: it.cfop,
    qtd: it.qtd,
    vl_unit: it.vl_unit,
    vl_total: it.vl_total,
    icms: it.icms,
    ipi: it.ipi,
    st: it.st,
    pis: it.pis,
    cofins: it.cofins,
    frete: it.frete,
    desconto: it.desconto,
  }));
  const { error: e2 } = await s.from('notas_entrada_itens').insert(itens);
  if (e2) throw new Error(e2.message);
  revalidatePath('/estoque');
}

async function confirmarNota(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin', 'financeiro');
  const { error } = await s.rpc('confirmar_nota', { nota: fd.get('nota_id') });
  if (error) throw new Error(error.message);
  revalidatePath('/estoque');
  revalidatePath('/contas');
}

export default async function Estoque() {
  const { s, m } = await exigir('master', 'admin', 'atendimento', 'mecanico', 'financeiro');
  const { data: pecas } = await s
    .from('pecas')
    .select('id,codigo,nome,preco_venda,custo_medio,estoque_min')
    .order('nome')
    .limit(200);
  const { data: saldos } = await s.from('movimentos_estoque').select('peca_id,qtd');
  const saldoMap = new Map<string, number>();
  (saldos ?? []).forEach((r: any) => {
    saldoMap.set(r.peca_id, (saldoMap.get(r.peca_id) ?? 0) + Number(r.qtd || 0));
  });
  const { data: notas } = await s
    .from('notas_entrada')
    .select('id,numero,fornecedor,total,status,emissao')
    .order('criado_em', { ascending: false })
    .limit(20);

  return (
    <>
      <h2>Estoque</h2>
      <p className="s">Peças, entrada manual e importação de NF-e (XML).</p>

      <div className="card tag">
        <h3>Importar XML da NF-e</h3>
        <form action={importarXml}>
          <input type="file" name="xml" accept=".xml,text/xml,application/xml" required />
          <button className="btn" type="submit">
            Ler XML e criar nota (conferir)
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Nova peça</h3>
        <form action={cadastrarPeca}>
          <input name="codigo" placeholder="Código (opcional)" />
          <input name="nome" placeholder="Nome da peça" required />
          <div className="grid3">
            <input name="preco" type="number" step="0.01" placeholder="Preço venda" />
            <input name="custo" type="number" step="0.01" placeholder="Custo médio" />
            <input name="min" type="number" step="1" placeholder="Estoque mín." />
          </div>
          <button className="btn" type="submit">
            Cadastrar peça
          </button>
        </form>
      </div>

      <h3>Peças</h3>
      {(pecas ?? []).length === 0 && <p className="s">Nenhuma peça cadastrada.</p>}
      {(pecas ?? []).map((p: any) => {
        const sal = saldoMap.get(p.id) ?? 0;
        const baixo = p.estoque_min != null && sal <= Number(p.estoque_min);
        return (
          <div key={p.id} className="card">
            <div className="row">
              <div className="sp">
                <b>{p.nome}</b>
                <div className="s">
                  {p.codigo ? `Cód. ${p.codigo} · ` : ''}
                  saldo {sal} {baixo ? '· baixo' : ''} · custo {brl(p.custo_medio)} · venda {brl(p.preco_venda)}
                </div>
              </div>
              <span className={'pill' + (baixo ? ' warn' : ' ok')}>{sal}</span>
            </div>
            <form action={entradaManual} className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <input type="hidden" name="peca_id" value={p.id} />
              <input name="qtd" type="number" step="0.01" placeholder="Qtd" style={{ width: 90 }} required />
              <input name="custo" type="number" step="0.01" placeholder="Custo unit." style={{ width: 110 }} />
              <input name="obs" placeholder="Obs" style={{ flex: 1, minWidth: 120 }} />
              <button className="btn sm" type="submit">
                Entrada
              </button>
            </form>
          </div>
        );
      })}

      <h3>Notas de entrada</h3>
      {(notas ?? []).length === 0 && <p className="s">Nenhuma nota importada.</p>}
      {(notas ?? []).map((n: any) => (
        <div key={n.id} className="card">
          <div className="row">
            <div className="sp">
              <b>
                NF {n.numero || '—'} · {n.fornecedor || 'Fornecedor'}
              </b>
              <div className="s">
                {n.emissao || ''} · {brl(n.total)} · {n.status}
              </div>
            </div>
            {n.status === 'conferir' && (
              <form action={confirmarNota}>
                <input type="hidden" name="nota_id" value={n.id} />
                <button className="btn sm" type="submit">
                  Confirmar / lançar
                </button>
              </form>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
