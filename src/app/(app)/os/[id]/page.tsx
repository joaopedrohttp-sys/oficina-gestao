import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ctx, exigir, brl } from '@/lib/supabase';
import { hojeISO } from '@/lib/tempo';

const num = (v: any) => Number(String(v ?? '').replace(',', '.'));
function volta(id: string, error?: { message: string } | null): never {
  if (error) redirect(`/os/${id}?erro=${encodeURIComponent(error.message)}`);
  revalidatePath('/os/' + id);
  redirect('/os/' + id);
}

async function addItem(fd: FormData) {
  'use server';
  const { s, m } = await ctx();
  const id = String(fd.get('ordem_id'));
  const { data: sv } = await s.from('servicos').select('nome,preco').eq('id', fd.get('servico_id')).single();
  const { error } = await s.from('ordem_itens').insert({
    empresa_id: m.empresa_id, ordem_id: id, servico_id: fd.get('servico_id'),
    mecanico_id: fd.get('mecanico_id') || null, descricao: sv.nome, preco: sv.preco,
  });
  volta(id, error);
}
async function delItem(fd: FormData) {
  'use server';
  const { s } = await ctx();
  const id = String(fd.get('ordem_id'));
  const { error } = await s.from('ordem_itens').delete().eq('id', fd.get('id'));
  volta(id, error);
}
async function status(fd: FormData) {
  'use server';
  const { s } = await ctx();
  const id = String(fd.get('ordem_id'));
  const { error } = await s.from('ordens').update({ status: fd.get('status') }).eq('id', id);
  volta(id, error);
}
async function pagar(fd: FormData) {
  'use server';
  await exigir('master', 'admin', 'financeiro');
  const { s } = await ctx();
  const id = String(fd.get('ordem_id'));
  const { error } = await s.rpc('marcar_paga', { ordem: id });
  volta(id, error);
}
async function usarPeca(fd: FormData) {
  'use server';
  const { s } = await ctx();
  const id = String(fd.get('ordem_id'));
  const { error } = await s.rpc('usar_peca', { ordem: id, peca: fd.get('peca_id'), q: num(fd.get('qtd')) });
  volta(id, error);
}
async function pecaGiro(fd: FormData) {
  'use server';
  const { s } = await ctx();
  const id = String(fd.get('ordem_id'));
  const { error } = await s.rpc('peca_giro_na_os', {
    ordem: id, descricao: String(fd.get('descricao')), q: num(fd.get('qtd')), custo: num(fd.get('custo')), preco: num(fd.get('preco')),
    forn: String(fd.get('forn') || '') || null,
  });
  volta(id, error);
}
async function salvarKm(fd: FormData) {
  'use server';
  const { s } = await ctx();
  const id = String(fd.get('ordem_id'));
  const km = Math.round(num(fd.get('km')));
  const { data: o } = await s.from('ordens').select('veiculo_id').eq('id', id).single();
  const { error } = await s.from('ordens').update({ km_entrada: km }).eq('id', id);
  if (!error && o?.veiculo_id) await s.from('veiculos').update({ km, km_data: hojeISO() }).eq('id', o.veiculo_id);
  volta(id, error);
}

const ETAPAS = [['aberta', 'Recebido'], ['orcamento', 'Orçamento'], ['em_servico', 'Em serviço'], ['pronta', 'Pronto']];

export default async function OS({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> }) {
  const { id } = await params;
  const { erro } = await searchParams;
  const { s, m } = await ctx();
  const { data: o } = await s.from('ordens')
    .select('*, clientes(nome,telefone,doc_tipo,doc_num), veiculos(placa,modelo), ordem_itens(id,descricao,preco,tipo,qtd,mecanicos(nome))').eq('id', id).single();
  if (!o) notFound();
  const { data: servs } = await s.from('servicos').select('id,categoria,nome,preco').order('categoria').order('nome');
  const { data: mecs } = await s.from('mecanicos').select('id,nome').eq('ativo', true).order('nome');
  const { data: pecas } = await s.from('v_saldo_pecas').select('id,nome,saldo,preco_venda').eq('giro', false).eq('ativo', true).gt('saldo', 0).order('nome');
  const cats = [...new Set((servs ?? []).map((x: any) => x.categoria))];
  const total = (o.ordem_itens ?? []).reduce((a: number, i: any) => a + Number(i.preco), 0);
  const h = await headers();
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://' + h.get('host');
  const link = `${site}/portal/${o.token_portal}`;
  const fone = String(o.clientes?.telefone ?? '').replace(/\D/g, '');
  const zap = `https://wa.me/${fone}?text=${encodeURIComponent('Olá! Acompanhe seu veículo e aprove o orçamento por aqui: ' + link)}`;
  const podePagar = ['master', 'admin', 'financeiro'].includes(m.papel);
  return (
    <>
      <h2>OS {o.numero}</h2>
      {erro && <p className="err" role="alert">{erro}</p>}
      <div className="card tag">
        <div className="row"><div className="sp"><h3>{o.clientes?.nome}</h3><span className="s">{o.clientes?.doc_tipo?.toUpperCase()} {o.clientes?.doc_num}<br />{o.clientes?.telefone}</span></div>
          <span className="pill">{o.veiculos?.placa ?? 'sem placa'}</span></div>
        <p className="s" style={{ marginTop: 8 }}>{o.veiculos?.modelo}</p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {ETAPAS.map(([k, n]) => (
            <form action={status} key={k}><input type="hidden" name="ordem_id" value={o.id} /><input type="hidden" name="status" value={k} />
              <button className={'btn sm' + (o.status === k ? '' : ' g')}>{n}</button></form>
          ))}
        </div>
        <form action={salvarKm} className="row" style={{ marginTop: 10 }}>
          <input type="hidden" name="ordem_id" value={o.id} />
          <input name="km" inputMode="numeric" defaultValue={o.km_entrada ?? ''} placeholder="Km de entrada" aria-label="Quilometragem de entrada" style={{ marginBottom: 0 }} />
          <button className="btn g sm">Salvar km</button>
        </form>
      </div>
      <h3>Serviços e peças</h3>
      <div className="card">
        {(o.ordem_itens ?? []).length === 0 && <p className="s">Nada lançado ainda. Escolha abaixo.</p>}
        {(o.ordem_itens ?? []).map((i: any) => (
          <div className="item" key={i.id}><span className="sp">{i.descricao}<br /><span className="s">{i.tipo === 'peca' ? `Peça, ${Number(i.qtd)} un` : i.mecanicos?.nome ?? 'sem mecânico'}</span></span><b>{brl(i.preco)}</b>
            <form action={delItem}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="ordem_id" value={o.id} /><button className="btn g sm" aria-label="Remover item">×</button></form></div>
        ))}
        <div className="tot"><span>Total</span><span>{brl(total)}</span></div>
      </div>
      <h3>Adicionar serviço</h3>
      <form action={addItem} className="card">
        <input type="hidden" name="ordem_id" value={o.id} />
        <select name="servico_id" aria-label="Serviço" required>
          <option value="">Escolha o serviço</option>
          {cats.map((c: any) => <optgroup key={c} label={c}>{(servs ?? []).filter((x: any) => x.categoria === c).map((x: any) => <option key={x.id} value={x.id}>{x.nome}, {brl(x.preco)}</option>)}</optgroup>)}
        </select>
        <select name="mecanico_id" aria-label="Mecânico responsável"><option value="">Mecânico responsável</option>{(mecs ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <button className="btn">Adicionar serviço</button>
      </form>
      <h3>Adicionar peça do estoque</h3>
      <form action={usarPeca} className="card">
        <input type="hidden" name="ordem_id" value={o.id} />
        <select name="peca_id" aria-label="Peça" required>
          <option value="">{(pecas ?? []).length ? 'Escolha a peça' : 'Sem peças com saldo'}</option>
          {(pecas ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.nome} (saldo {Number(p.saldo)}), {brl(p.preco_venda)}</option>)}
        </select>
        <input name="qtd" inputMode="decimal" defaultValue="1" placeholder="Quantidade" required />
        <button className="btn">Baixar do estoque e lançar</button>
      </form>
      <h3>Peça de giro (comprada para esta OS)</h3>
      <p className="s">Não entra no estoque: o custo e o valor de venda ficam só nesta OS.</p>
      <form action={pecaGiro} className="card">
        <input type="hidden" name="ordem_id" value={o.id} />
        <input name="descricao" placeholder="Peça" required />
        <input name="qtd" inputMode="decimal" defaultValue="1" placeholder="Quantidade" required />
        <input name="custo" inputMode="decimal" placeholder="Custo por unidade" required />
        <input name="preco" inputMode="decimal" placeholder="Valor total cobrado do cliente" required />
        <input name="forn" placeholder="Fornecedor (opcional)" />
        <button className="btn g">Lançar peça de giro</button>
      </form>
      <a className="btn g" href={zap} target="_blank" rel="noreferrer">Enviar link ao cliente pelo WhatsApp</a>
      {podePagar && (o.paga_em
        ? <p className="s" style={{ marginTop: 10 }}><span className="pill ok">Paga</span> A comissão entra no fechamento.</p>
        : <form action={pagar} style={{ marginTop: 10 }}><input type="hidden" name="ordem_id" value={o.id} /><button className="btn">Registrar pagamento</button></form>)}
    </>
  );
}
