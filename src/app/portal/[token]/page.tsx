import { sb, brl } from '@/lib/supabase';

const ETAPAS = [['aberta', 'Recebido'], ['orcamento', 'Orçamento'], ['em_servico', 'Em serviço'], ['pronta', 'Pronto'], ['entregue', 'Entregue']];

export default async function Portal({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await sb();
  const { data: o } = await s.rpc('portal_ordem', { tok: token });
  if (!o) return <main className="wrap"><h2>Link inválido</h2><p className="s">Peça um novo link à oficina.</p></main>;
  const idx = ETAPAS.findIndex(([k]) => k === o.status);
  const total = (o.itens ?? []).reduce((a: number, i: any) => a + Number(i.preco), 0);
  return (
    <main className="wrap" style={{ ['--brand' as any]: o.cor ?? '#0f5f6b' }}>
      <h2>Olá, {o.cliente}</h2>
      <p className="s">{o.oficina}: {o.modelo} {o.placa}</p>
      <div className="card tag">
        <h3>Seu carro agora: {ETAPAS[idx]?.[1]}</h3>
        <div style={{ display: 'flex', gap: 4, margin: '10px 0' }}>{ETAPAS.map(([k], i) => <i key={k} style={{ flex: 1, height: 8, borderRadius: 4, background: i <= idx ? 'var(--brand)' : 'var(--line)' }} />)}</div>
      </div>
      <h3>Serviços da OS {o.numero}</h3>
      <div className="card">
        {(o.itens ?? []).map((i: any, n: number) => <div className="item" key={n}><span className="sp">{i.descricao}</span><b>{brl(i.preco)}</b></div>)}
        <div className="tot"><span>Total</span><span>{brl(total)}</span></div>
      </div>
      <h3>Histórico</h3>
      {(o.historico ?? []).length === 0 && <p className="s">Esta é a primeira visita registrada.</p>}
      {(o.historico ?? []).map((h: any) => <div className="card" key={h.numero}>OS {h.numero}, {new Date(h.data).toLocaleDateString('pt-BR')} <span className="pill">{h.status}</span></div>)}
    </main>
  );
}
