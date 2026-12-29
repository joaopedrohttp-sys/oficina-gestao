import { revalidatePath } from 'next/cache';
import { exigir } from '@/lib/supabase';

async function novoLead(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const { error } = await s.from('leads').insert({
    empresa_id: m.empresa_id,
    nome: String(fd.get('nome') || '').trim(),
    telefone: String(fd.get('telefone') || '').replace(/[^\d+]/g, '') || null,
    origem: String(fd.get('origem') || '') || null,
    status: 'novo',
    obs: String(fd.get('obs') || '') || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function atualizarLead(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin', 'atendimento');
  const { error } = await s
    .from('leads')
    .update({
      status: String(fd.get('status')),
      proxima_acao: String(fd.get('proxima_acao') || '') || null,
      obs: String(fd.get('obs') || '') || null,
    })
    .eq('id', fd.get('id'));
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function novaRegra(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const meses = Number(fd.get('meses') || 0) || null;
  const km = Number(fd.get('km') || 0) || null;
  const { error } = await s.from('regras_lembrete').insert({
    empresa_id: m.empresa_id,
    nome: String(fd.get('nome') || '').trim(),
    meses,
    km,
    ativo: true,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

export default async function CRM() {
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const { data: leads } = await s
    .from('leads')
    .select('id,nome,telefone,origem,status,proxima_acao,obs,criado_em')
    .order('criado_em', { ascending: false })
    .limit(50);
  const { data: regras } = await s.from('regras_lembrete').select('id,nome,meses,km,ativo').order('nome');
  let lembretes: any[] = [];
  try {
    const { data } = await s.rpc('lembretes_manutencao', { emp: m.empresa_id, aviso: 30 });
    lembretes = data ?? [];
  } catch {
    lembretes = [];
  }

  return (
    <>
      <h2>CRM</h2>
      <p className="s">Leads, regras de lembrete e manutenções próximas.</p>

      <div className="card">
        <h3>Novo lead</h3>
        <form action={novoLead}>
          <input name="nome" placeholder="Nome" required />
          <input name="telefone" placeholder="Telefone" />
          <input name="origem" placeholder="Origem (indicação, Instagram…)" />
          <input name="obs" placeholder="Observação" />
          <button className="btn" type="submit">
            Salvar lead
          </button>
        </form>
      </div>

      <h3>Leads</h3>
      {(leads ?? []).length === 0 && <p className="s">Nenhum lead ainda.</p>}
      {(leads ?? []).map((l: any) => (
        <div key={l.id} className="card">
          <div className="row">
            <div className="sp">
              <b>{l.nome}</b>
              <div className="s">
                {l.telefone || 'sem telefone'} · {l.origem || '—'} · {l.status}
              </div>
            </div>
            <span className="pill">{l.status}</span>
          </div>
          <form action={atualizarLead} style={{ marginTop: 8 }}>
            <input type="hidden" name="id" value={l.id} />
            <select name="status" defaultValue={l.status}>
              {['novo', 'contato', 'orcamento', 'ganho', 'perdido'].map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <input name="proxima_acao" type="date" defaultValue={l.proxima_acao || ''} />
            <input name="obs" defaultValue={l.obs || ''} placeholder="Obs" />
            <button className="btn sm" type="submit">
              Atualizar
            </button>
          </form>
        </div>
      ))}

      <h3>Lembretes de manutenção (30 dias)</h3>
      {lembretes.length === 0 && <p className="s">Nenhum lembrete no período ou regras ainda não configuradas.</p>}
      {lembretes.slice(0, 30).map((r: any, i: number) => (
        <div key={i} className="card">
          <b>
            {r.cliente} · {r.placa}
          </b>
          <div className="s">
            {r.regra} · vence {r.vence_em || '—'} · {r.situacao || ''} · {r.telefone || ''}
          </div>
        </div>
      ))}

      <div className="card">
        <h3>Nova regra de lembrete</h3>
        <form action={novaRegra}>
          <input name="nome" placeholder="Nome da regra (ex.: Troca de óleo)" required />
          <div className="grid3">
            <input name="meses" type="number" placeholder="Meses" />
            <input name="km" type="number" placeholder="Km" />
          </div>
          <button className="btn" type="submit">
            Criar regra
          </button>
        </form>
        {(regras ?? []).map((r: any) => (
          <div key={r.id} className="item">
            <span className="sp">
              {r.nome} {r.meses ? `· ${r.meses} meses` : ''} {r.km ? `· ${r.km} km` : ''}
            </span>
            <span className={'pill' + (r.ativo ? ' ok' : '')}>{r.ativo ? 'ativa' : 'off'}</span>
          </div>
        ))}
      </div>
    </>
  );
}
