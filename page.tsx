import Link from 'next/link';
import { exigir, brl } from '@/lib/supabase';

const PER: Record<string, [string, number, number]> = { semana: ['Semanal', 7, 0.25], quinzena: ['Quinzenal', 15, 0.5], mes: ['Mensal', 30, 1] };

export default async function Financeiro({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p = 'quinzena' } = await searchParams;
  const { s, m } = await exigir('master', 'admin', 'financeiro');
  const [, dias, fator] = PER[p] ?? PER.quinzena;
  const fim = new Date(); const ini = new Date(fim.getTime() - (dias - 1) * 864e5);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const { data } = await s.rpc('comissoes_periodo', { emp: m.empresa_id, ini: iso(ini), fim: iso(fim) });
  const linhas = (data ?? []).map((r: any) => ({ ...r, fx: Number(r.fixo) * fator, com: Number(r.comissao) }));
  const total = linhas.reduce((a: number, r: any) => a + r.fx + r.com, 0);
  const { data: abertas } = await s.from('ordens').select('id,numero,clientes(nome)').eq('status', 'pronta').is('paga_em', null);
  return (
    <>
      <h2>Fechamento de comissões</h2>
      <p className="s">Período: {iso(ini)} a {iso(fim)}. A comissão conta só as OS pagas.</p>
      <div className="row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        {Object.entries(PER).map(([k, [n]]) => <Link key={k} href={'/financeiro?p=' + k} className={'btn sm' + (k === p ? '' : ' g')}>{n}</Link>)}
      </div>
      <div className="card">
        <table><thead><tr><th>Mecânico</th><th>Fixo</th><th>Comissão</th><th>Total</th></tr></thead>
          <tbody>{linhas.map((r: any) => <tr key={r.mecanico_id}><td>{r.nome}</td><td>{brl(r.fx)}</td><td>{brl(r.com)}</td><td><b>{brl(r.fx + r.com)}</b></td></tr>)}</tbody></table>
        {linhas.length === 0 && <p className="s">Cadastre mecânicos em Cadastros.</p>}
        <div className="tot"><span>Folha estimada</span><span>{brl(total)}</span></div>
        <p className="s" style={{ marginTop: 8 }}>Estimativa para conferência. Encargos e folha oficial ficam com a contabilidade.</p>
      </div>
      <h3>Prontas e ainda não pagas</h3>
      {(abertas ?? []).length === 0 && <p className="s">Nenhuma pendente.</p>}
      {(abertas ?? []).map((o: any) => <Link key={o.id} href={'/os/' + o.id} className="card" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>OS {o.numero}: {o.clientes?.nome}</Link>)}
    </>
  );
}
