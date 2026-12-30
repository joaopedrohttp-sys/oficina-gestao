import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { exigir } from '@/lib/supabase';
import {
  gerarRespostaAssistente,
  gerarSugestoesOperacionais,
  iaLlmDisponivel,
  type ContextoOficina,
  type FatoConhecimento,
} from '@/lib/rag';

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

async function adicionarFato(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const { error } = await s.from('empresa_conhecimento').insert({
    empresa_id: m.empresa_id,
    tipo: String(fd.get('tipo') || 'fato'),
    titulo: String(fd.get('titulo') || '').trim() || null,
    conteudo: String(fd.get('conteudo') || '').trim(),
    fonte: 'manual',
  });
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function perguntarAssistente(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const pergunta = String(fd.get('pergunta') || '').trim();
  if (!pergunta) return;

  let contexto: ContextoOficina = {};
  try {
    const { data } = await s.rpc('crm_contexto_empresa', { emp: m.empresa_id });
    contexto = (data as ContextoOficina) ?? {};
  } catch {
    contexto = {};
  }

  const { data: fatosRows } = await s
    .from('empresa_conhecimento')
    .select('id,tipo,titulo,conteudo,fonte')
    .eq('ativo', true)
    .order('criado_em', { ascending: false })
    .limit(30);

  const fatos = (fatosRows ?? []) as FatoConhecimento[];

  let lembretesCount = 0;
  let inativosCount = 0;
  try {
    const { data: lem } = await s.rpc('lembretes_manutencao', { emp: m.empresa_id, aviso: 30 });
    lembretesCount = (lem ?? []).length;
  } catch {
    /* ok */
  }
  try {
    const { data: ina } = await s.rpc('clientes_inativos', { emp: m.empresa_id, dias: 180 });
    inativosCount = (ina ?? []).length;
  } catch {
    /* ok */
  }

  const { count: leadsParados } = await s
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .in('status', ['novo', 'contato', 'orcamento'])
    .is('proxima_acao', null);

  const sugestoes = gerarSugestoesOperacionais({
    contexto,
    lembretesCount,
    inativosCount,
    leadsParados: leadsParados ?? 0,
  });

  const result = await gerarRespostaAssistente({
    contexto,
    fatos,
    pergunta,
    sugestoes,
  });

  await s.from('ia_eventos').insert({
    empresa_id: m.empresa_id,
    tipo: 'consulta',
    pergunta,
    resposta: result.texto,
    meta: {
      fonte: result.fonte,
      modelo: result.modelo ?? null,
      erro: result.erro ?? null,
    },
  });

  revalidatePath('/crm');
}

export default async function CRM() {
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const llmOn = iaLlmDisponivel();

  const { data: leads } = await s
    .from('leads')
    .select('id,nome,telefone,origem,status,proxima_acao,obs,criado_em')
    .order('criado_em', { ascending: false })
    .limit(50);

  const { data: regras } = await s.from('regras_lembrete').select('id,nome,meses,km,ativo').order('nome');

  let lembretes: any[] = [];
  let inativos: any[] = [];
  let contexto: ContextoOficina = {};

  try {
    const { data } = await s.rpc('lembretes_manutencao', { emp: m.empresa_id, aviso: 30 });
    lembretes = data ?? [];
  } catch {
    lembretes = [];
  }
  try {
    const { data } = await s.rpc('clientes_inativos', { emp: m.empresa_id, dias: 180 });
    inativos = data ?? [];
  } catch {
    inativos = [];
  }
  try {
    const { data } = await s.rpc('crm_contexto_empresa', { emp: m.empresa_id });
    contexto = (data as ContextoOficina) ?? {};
  } catch {
    contexto = {};
  }

  const { data: fatos } = await s
    .from('empresa_conhecimento')
    .select('id,tipo,titulo,conteudo,fonte,criado_em')
    .eq('ativo', true)
    .order('criado_em', { ascending: false })
    .limit(20);

  const { data: ultimasConsultas } = await s
    .from('ia_eventos')
    .select('id,pergunta,resposta,meta,criado_em')
    .eq('tipo', 'consulta')
    .order('criado_em', { ascending: false })
    .limit(5);

  const leadsParados = (leads ?? []).filter(
    (l: any) => ['novo', 'contato', 'orcamento'].includes(l.status) && !l.proxima_acao
  ).length;

  const sugestoes = gerarSugestoesOperacionais({
    contexto,
    lembretesCount: lembretes.length,
    inativosCount: inativos.length,
    leadsParados,
  });

  return (
    <>
      <h2>CRM</h2>
      <p className="s">Leads, lembretes, reativação e assistente da oficina (IA fase 2).</p>

      <div className="card tag">
        <h3>Assistente da oficina</h3>
        <p className="s">
          {llmOn ? (
            <>
              <span className="pill ok">LLM ativo</span> Respostas via API (Grok/xAI ou provedor configurado) + contexto
              RAG da oficina.
            </>
          ) : (
            <>
              <span className="pill">modo local</span> Configure <code>AI_API_KEY</code> no Vercel para ativar o Grok.
              Sugestões e atalhos continuam funcionando offline.
            </>
          )}
        </p>
        {sugestoes.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            {sugestoes.map((sg) => (
              <div key={sg.id} className="item">
                <span className={'pill' + (sg.prioridade === 'alta' ? ' warn' : '')}>{sg.prioridade}</span>
                <span className="sp">
                  <b>{sg.titulo}</b>
                  <div className="s">{sg.detalhe}</div>
                </span>
                {sg.acaoHref && (
                  <Link href={sg.acaoHref} className="btn sm g">
                    Abrir
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
        <form action={perguntarAssistente}>
          <input
            name="pergunta"
            placeholder="Ex.: o que priorizar hoje? qual a política de garantia?"
            required
          />
          <button className="btn" type="submit">
            Perguntar
          </button>
        </form>
        {(ultimasConsultas ?? []).map((ev: any) => (
          <div key={ev.id} className="card" style={{ marginTop: 8 }}>
            <div className="s">
              Você: {ev.pergunta}{' '}
              {ev.meta?.fonte === 'llm' ? (
                <span className="pill ok">llm {ev.meta?.modelo || ''}</span>
              ) : (
                <span className="pill">local</span>
              )}
            </div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{ev.resposta}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3>Base de conhecimento</h3>
        <p className="s">Fatos que alimentam o RAG (garantia, horários, processos).</p>
        <form action={adicionarFato}>
          <select name="tipo" defaultValue="fato">
            <option value="fato">Fato</option>
            <option value="processo">Processo</option>
            <option value="preferencia">Preferência</option>
            <option value="resumo">Resumo</option>
            <option value="outro">Outro</option>
          </select>
          <input name="titulo" placeholder="Título (opcional)" />
          <input name="conteudo" placeholder="Ex.: Garantia de 90 dias em serviços de motor" required />
          <button className="btn" type="submit">
            Salvar fato
          </button>
        </form>
        {(fatos ?? []).length === 0 && <p className="s">Nenhum fato ainda.</p>}
        {(fatos ?? []).map((f: any) => (
          <div key={f.id} className="item">
            <span className="pill">{f.tipo}</span>
            <span className="sp">
              {f.titulo ? <b>{f.titulo}: </b> : null}
              {f.conteudo}
            </span>
          </div>
        ))}
      </div>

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

      <h3>Clientes inativos (reativação)</h3>
      {inativos.length === 0 && <p className="s">Nenhum inativo com aceite de marketing no critério atual.</p>}
      {inativos.slice(0, 20).map((c: any) => (
        <div key={c.cliente_id} className="card">
          <b>{c.nome}</b>
          <div className="s">
            {c.telefone || ''} · última visita {c.ultima_visita || '—'} · {c.placa || ''} {c.modelo || ''}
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
