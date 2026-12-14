import { revalidatePath } from 'next/cache';
import { exigir, brl } from '@/lib/supabase';

async function novoServico(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const pct = String(fd.get('comissao_pct') || '');
  const { error } = await s.from('servicos').insert({ empresa_id: m.empresa_id, categoria: fd.get('categoria'), nome: fd.get('nome'), preco: Number(fd.get('preco')), comissao_pct: pct === '' ? null : Number(pct) });
  if (error) throw new Error(error.message);
  revalidatePath('/cadastros');
}
async function novoMecanico(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const { error } = await s.from('mecanicos').insert({ empresa_id: m.empresa_id, nome: fd.get('nome'), comissao_pct: Number(fd.get('comissao_pct') || 30), fixo: Number(fd.get('fixo') || 0) });
  if (error) throw new Error(error.message);
  revalidatePath('/cadastros');
}

export default async function Cadastros() {
  const { s } = await exigir('master', 'admin');
  const { data: servs } = await s.from('servicos').select('id,categoria,nome,preco,comissao_pct').order('categoria').order('nome');
  const { data: mecs } = await s.from('mecanicos').select('id,nome,comissao_pct,fixo').order('nome');
  return (
    <>
      <h2>Mecânicos</h2>
      <div className="card">
        {(mecs ?? []).map((x: any) => <div className="item" key={x.id}><span className="sp">{x.nome}</span><span className="pill">{x.comissao_pct}%</span><span className="s">fixo {brl(x.fixo)}</span></div>)}
        {(mecs ?? []).length === 0 && <p className="s">Nenhum mecânico ainda.</p>}
      </div>
      <form action={novoMecanico} className="card">
        <input name="nome" placeholder="Nome do mecânico" required />
        <input name="comissao_pct" type="number" step="0.01" min="0" max="100" placeholder="Comissão padrão, %" />
        <input name="fixo" type="number" step="0.01" min="0" placeholder="Salário fixo mensal" />
        <button className="btn">Adicionar mecânico</button>
      </form>
      <h2>Serviços</h2>
      <p className="s">A comissão segue esta ordem: regra do serviço com o mecânico, depois o % do serviço, depois o % do mecânico.</p>
      <div className="card">
        {(servs ?? []).map((x: any) => <div className="item" key={x.id}><span className="sp">{x.nome}<br /><span className="s">{x.categoria}</span></span><b>{brl(x.preco)}</b>{x.comissao_pct != null && <span className="pill">{x.comissao_pct}%</span>}</div>)}
      </div>
      <form action={novoServico} className="card">
        <input name="categoria" placeholder="Categoria, ex.: Freios" required />
        <input name="nome" placeholder="Nome do serviço" required />
        <input name="preco" type="number" step="0.01" min="0" placeholder="Preço" required />
        <input name="comissao_pct" type="number" step="0.01" min="0" max="100" placeholder="Comissão deste serviço, % (opcional)" />
        <button className="btn">Adicionar serviço</button>
      </form>
    </>
  );
}
