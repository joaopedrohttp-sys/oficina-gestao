import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ctx, exigir, brl } from '@/lib/supabase';

async function addItem(fd: FormData) {
  'use server';
  const { s, m } = await ctx();
  const { data: sv } = await s.from('servicos').select('nome,preco').eq('id', fd.get('servico_id')).single();
  const { error } = await s.from('ordem_itens').insert({
    empresa_id: m.empresa_id, ordem_id: fd.get('ordem_id'), servico_id: fd.get('servico_id'),
    mecanico_id: fd.get('mecanico_id') || null, descricao: sv.nome, preco: sv.preco,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/os/' + fd.get('ordem_id'));
}
async function delItem(fd: FormData) {
  'use server';
  const { s } = await ctx();
  await s.from('ordem_itens').delete().eq('id', fd.get('id'));
  revalidatePath('/os/' + fd.get('ordem_id'));
}
async function status(fd: FormData) {
  'use server';
  const { s } = await ctx();
  await s.from('ordens').update({ status: fd.get('status') }).eq('id', fd.get('ordem_id'));
  revalidatePath('/os/' + fd.get('ordem_id'));
}
async function pagar(fd: FormData) {
  'use server';
  await exigir('master', 'admin', 'financeiro');
  const { s } = await ctx();
  const { error } = await s.rpc('marcar_paga', { ordem: fd.get('ordem_id') });
  if (error) throw new Error(error.message);
  revalidatePath('/os/' + fd.get('ordem_id'));
}

const ETAPAS = [['aberta', 'Recebido'], ['orcamento', 'Orçamento'], ['em_servico', 'Em serviço'], ['pronta', 'Pronto']];

export default async function OS({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, m } = await ctx();
  const { data: o } = await s.from('ordens')
    .select('*, clientes(nome,telefone,doc_tipo,doc_num), veiculos(placa,modelo), ordem_itens(id,descricao,preco,mecanicos(nome))').eq('id', id).single();
  if (!o) notFound();
  const { data: servs } = await s.from('servicos').select('id,categoria,nome,preco').order('categoria').order('nome');
  const { data: mecs } = await s.from('mecanicos').select('id,nome').eq('ativo', true).order('nome');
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
      </div>
      <h3>Serviços</h3>
      <div className="card">
        {(o.ordem_itens ?? []).length === 0 && <p className="s">Nenhum serviço ainda. Escolha um abaixo.</p>}
        {(o.ordem_itens ?? []).map((i: any) => (
          <div className="item" key={i.id}><span className="sp">{i.descricao}<br /><span className="s">{i.mecanicos?.nome ?? 'sem mecânico'}</span></span><b>{brl(i.preco)}</b>
            <form action={delItem}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="ordem_id" value={o.id} /><button className="btn g sm" aria-label="Remover serviço">×</button></form></div>
        ))}
        <div className="tot"><span>Total</span><span>{brl(total)}</span></div>
      </div>
      <form action={addItem} className="card">
        <input type="hidden" name="ordem_id" value={o.id} />
        <select name="servico_id" aria-label="Serviço" required>
          <option value="">Escolha o serviço</option>
          {cats.map((c: any) => <optgroup key={c} label={c}>{(servs ?? []).filter((x: any) => x.categoria === c).map((x: any) => <option key={x.id} value={x.id}>{x.nome}, {brl(x.preco)}</option>)}</optgroup>)}
        </select>
        <select name="mecanico_id" aria-label="Mecânico responsável"><option value="">Mecânico responsável</option>{(mecs ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <button className="btn">Adicionar serviço</button>
      </form>
      <a className="btn g" href={zap} target="_blank" rel="noreferrer">Enviar link ao cliente pelo WhatsApp</a>
      {podePagar && (o.paga_em
        ? <p className="s" style={{ marginTop: 10 }}><span className="pill ok">Paga</span> A comissão entra no fechamento.</p>
        : <form action={pagar} style={{ marginTop: 10 }}><input type="hidden" name="ordem_id" value={o.id} /><button className="btn">Registrar pagamento</button></form>)}
    </>
  );
}
