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

function waLink(telefone: string | null | undefined, texto: string) {
  const d = String(telefone || '').replace(/\D/g, '');
  if (!d) return null;
  const num = d.startsWith('55') || d.startsWith('595') || d.startsWith('54') ? d : '55' + d;
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
}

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
      nome: String(fd.get('nome') || '').trim(),
      telefone: String(fd.get('telefone') || '').replace(/[^\d+]/g, '') || null,
      status: String(fd.get('status')),
      proxima_acao: String(fd.get('proxima_acao') || '') || null,
      obs: String(fd.get('obs') || '') || null,
      origem: String(fd.get('origem') || '') || null,
    })
    .eq('id', fd.get('id'));
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function excluirLead(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin', 'atendimento');
  const { error } = await s.from('leads').delete().eq('id', fd.get('id'));
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function converterLead(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const leadId = String(fd.get('id'));
  const { data: lead, error: e1 } = await s.from('leads').select('*').eq('id', leadId).single();
  if (e1 || !lead) throw new Error(e1?.message || 'Lead não encontrado');

  const { data: cliente, error: e2 } = await s
    .from('clientes')
    .insert({
      empresa_id: m.empresa_id,
      nome: lead.nome,
      telefone: lead.telefone,
      doc_tipo: 'outro',
      doc_num: null,
      aceita_marketing: true,
    })
    .select('id')
    .single();
  if (e2) throw new Error(e2.message);

  await s.from('leads').update({ status: 'ganho', obs: (lead.obs || '') + ' → convertido em cliente' }).eq('id', leadId);

  await s.from('contatos_log').insert({
    empresa_id: m.empresa_id,
    lead_id: leadId,
    cliente_id: cliente.id,
    canal: 'sistema',
    motivo: 'conversao',
    texto: 'Lead convertido em cliente',
  });

  const abrirOs = fd.get('abrir_os') === 'on';
  if (abrirOs) {
    const { data: os, error: e3 } = await s
      .from('ordens')
      .insert({ empresa_id: m.empresa_id, cliente_id: cliente.id, status: 'orcamento' })
      .select('id')
      .single();
    if (e3) throw new Error(e3.message);
    revalidatePath('/crm');
    const { redirect } = await import('next/navigation');
    redirect('/os/' + os.id);
  }

  revalidatePath('/crm');
}

async function logContato(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const { error } = await s.from('contatos_log').insert({
    empresa_id: m.empresa_id,
    cliente_id: String(fd.get('cliente_id') || '') || null,
    lead_id: String(fd.get('lead_id') || '') || null,
    canal: String(fd.get('canal') || 'whatsapp'),
    motivo: String(fd.get('motivo') || 'lembrete'),
    texto: String(fd.get('texto') || '') || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function novaRegra(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const meses = Number(fd.get('meses') || 0) || null;
  const km = Number(fd.get('km') || 0) || null;
  const servico_id = String(fd.get('servico_id') || '') || null;
  if (!servico_id) throw new Error('Selecione o serviço vinculado à regra (obrigatório para gerar lembretes)');
  if (!meses && !km) throw new Error('Informe meses e/ou km');
  const { error } = await s.from('regras_lembrete').insert({
    empresa_id: m.empresa_id,
    nome: String(fd.get('nome') || '').trim(),
    servico_id,
    meses,
    km,
    ativo: true,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function atualizarRegra(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin');
  const meses = Number(fd.get('meses') || 0) || null;
  const km = Number(fd.get('km') || 0) || null;
  const { error } = await s
    .from('regras_lembrete')
    .update({
      nome: String(fd.get('nome') || '').trim(),
      servico_id: String(fd.get('servico_id') || '') || null,
      meses,
      km,
      ativo: fd.get('ativo') === 'on',
    })
    .eq('id', fd.get('id'));
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function excluirRegra(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin');
  const { error } = await s.from('regras_lembrete').delete().eq('id', fd.get('id'));
  if (error) throw new Error(error.message);
  revalidatePath('/crm');
}

async function salvarConfigCrm(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const km = Math.max(0, Number(fd.get('km_dia_padrao') || 40));
  const dias = Math.max(1, Number(fd.get('reativar_dias') || 180));
  const aviso = Math.max(1, Number(fd.get('aviso_dias') || 30));
  const { error } = await s
    .from('empresas')
    .update({ km_dia_padrao: km, reativar_dias: dias })
    .eq('id', m.empresa_id);
  if (error) throw new Error(error.message);
  // aviso_dias fica só na querystring da página via form GET-like revalidate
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
    const { count } = await s
      .from('clientes')
      .select('id', { count: 'exact', head: true })
      .eq('empresa_id', m.empresa_id);
    contexto = { clientes_total: count ?? 0 };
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
    lembretesCount = (lem ?? []).filter((x: any) => x.aceita).length;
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

  const result = await gerarRespostaAssistente({ contexto, fatos, pergunta, sugestoes });

  await s.from('ia_eventos').insert({
    empresa_id: m.empresa_id,
    tipo: 'consulta',
    pergunta,
    resposta: result.texto,
    meta: { fonte: result.fonte, modelo: result.modelo ?? null, erro: result.erro ?? null },
  });

  revalidatePath('/crm');
}

export default async function CRM({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; aviso?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q || '').trim();
  const statusFiltro = (sp.status || '').trim();
  const avisoDias = Math.max(1, Number(sp.aviso || 30) || 30);

  const { s, m } = await exigir('master', 'admin', 'atendimento');
  const llmOn = iaLlmDisponivel();

  const { data: empresa } = await s
    .from('empresas')
    .select('km_dia_padrao, reativar_dias')
    .eq('id', m.empresa_id)
    .single();

  const reativarDias = empresa?.reativar_dias ?? 180;
  const kmDia = empresa?.km_dia_padrao ?? 40;

  let leadsQuery = s
    .from('leads')
    .select('id,nome,telefone,origem,status,proxima_acao,obs,criado_em')
    .order('criado_em', { ascending: false })
    .limit(100);

  if (statusFiltro) leadsQuery = leadsQuery.eq('status', statusFiltro);
  if (q) leadsQuery = leadsQuery.or(`nome.ilike.%${q}%,telefone.ilike.%${q}%,origem.ilike.%${q}%`);

  const { data: leads } = await leadsQuery;

  const { data: regras } = await s
    .from('regras_lembrete')
    .select('id,nome,meses,km,ativo,servico_id, servicos(nome)')
    .order('nome');

  const { data: servicos } = await s.from('servicos').select('id,nome,categoria').order('categoria').order('nome');

  let lembretes: any[] = [];
  let inativos: any[] = [];
  let contexto: ContextoOficina = {};
  const erros: string[] = [];

  try {
    const { data, error } = await s.rpc('lembretes_manutencao', { emp: m.empresa_id, aviso: avisoDias });
    if (error) erros.push('Lembretes: ' + error.message);
    else lembretes = data ?? [];
  } catch (e: any) {
    erros.push('Lembretes: ' + (e?.message || 'falha ao consultar — rode a migration 0005_crm.sql'));
  }

  try {
    const { data, error } = await s.rpc('clientes_inativos', { emp: m.empresa_id, dias: reativarDias });
    if (error) erros.push('Inativos: ' + error.message);
    else inativos = data ?? [];
  } catch (e: any) {
    erros.push('Inativos: ' + (e?.message || 'falha ao consultar'));
  }

  try {
    const { data, error } = await s.rpc('crm_contexto_empresa', { emp: m.empresa_id });
    if (error) {
      const { count } = await s
        .from('clientes')
        .select('id', { count: 'exact', head: true })
        .eq('empresa_id', m.empresa_id);
      contexto = { clientes_total: count ?? 0 };
    } else contexto = (data as ContextoOficina) ?? {};
  } catch {
    const { count } = await s
      .from('clientes')
      .select('id', { count: 'exact', head: true })
      .eq('empresa_id', m.empresa_id);
    contexto = { clientes_total: count ?? 0 };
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

  const leadIds = (leads ?? []).map((l: any) => l.id);
  const { data: logsLeads } =
    leadIds.length > 0
      ? await s
          .from('contatos_log')
          .select('id,lead_id,canal,motivo,texto,criado_em')
          .in('lead_id', leadIds)
          .order('criado_em', { ascending: false })
          .limit(50)
      : { data: [] as any[] };

  const logsPorLead = new Map<string, any[]>();
  (logsLeads ?? []).forEach((log: any) => {
    const arr = logsPorLead.get(log.lead_id) ?? [];
    arr.push(log);
    logsPorLead.set(log.lead_id, arr);
  });

  // Separa lembretes autorizados vs sem aceite
  const lembretesOk = lembretes.filter((r: any) => r.aceita);
  const lembretesSemAceite = lembretes.filter((r: any) => !r.aceita);

  const leadsParados = (leads ?? []).filter(
    (l: any) => ['novo', 'contato', 'orcamento'].includes(l.status) && !l.proxima_acao
  ).length;

  const sugestoes = gerarSugestoesOperacionais({
    contexto,
    lembretesCount: lembretesOk.length,
    inativosCount: inativos.length,
    leadsParados,
  });

  return (
    <>
      <h2>CRM</h2>
      <p className="s">Leads, lembretes, reativação e assistente da oficina.</p>

      {erros.length > 0 && (
        <div className="card tag" style={{ borderColor: 'hsl(0 70% 45%)' }}>
          <b>Atenção — consultas com erro</b>
          <ul className="s">
            {erros.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          <p className="s">Confira se as migrations 0005_crm.sql e 0006_crm_ia.sql foram aplicadas no Supabase.</p>
        </div>
      )}

      <div className="card">
        <h3>Configuração da oficina</h3>
        <p className="s">Km médio/dia e dias para reativação (usados nos cálculos de lembrete e inativos).</p>
        <form action={salvarConfigCrm}>
          <label className="s">Km médio por dia</label>
          <input name="km_dia_padrao" type="number" min={0} defaultValue={kmDia} />
          <label className="s">Dias sem visita = inativo</label>
          <input name="reativar_dias" type="number" min={1} defaultValue={reativarDias} />
          <button className="btn sm" type="submit">
            Salvar config
          </button>
        </form>
        <form className="row" style={{ marginTop: 8 }}>
          <label className="s">Janela de aviso dos lembretes (dias)</label>
          <input name="aviso" type="number" min={1} defaultValue={avisoDias} />
          <button className="btn sm g" type="submit">
            Aplicar janela
          </button>
        </form>
      </div>

      <div className="card tag">
        <h3>Assistente da oficina</h3>
        <p className="s">
          {llmOn ? (
            <>
              <span className="pill ok">LLM ativo</span> Grok/API + contexto RAG
            </>
          ) : (
            <>
              <span className="pill">modo local</span> Defina <code>AI_API_KEY</code> no Vercel para Grok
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
          <input name="pergunta" placeholder="Ex.: quantos clientes? o que priorizar hoje?" required />
          <button className="btn" type="submit">
            Perguntar
          </button>
        </form>
        {(ultimasConsultas ?? []).map((ev: any) => (
          <div key={ev.id} className="card" style={{ marginTop: 8 }}>
            <div className="s">
              Você: {ev.pergunta}{' '}
              {ev.meta?.fonte === 'llm' ? (
                <span className="pill ok">llm</span>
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
          <input name="origem" placeholder="Origem" />
          <input name="obs" placeholder="Observação" />
          <button className="btn" type="submit">
            Salvar lead
          </button>
        </form>
      </div>

      <h3>Leads</h3>
      <form className="row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <input name="q" defaultValue={q} placeholder="Buscar nome, telefone, origem" />
        <select name="status" defaultValue={statusFiltro}>
          <option value="">Todos status</option>
          {['novo', 'contato', 'orcamento', 'ganho', 'perdido'].map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <button className="btn sm" type="submit">
          Filtrar
        </button>
      </form>

      {(leads ?? []).length === 0 && <p className="s">Nenhum lead encontrado.</p>}
      {(leads ?? []).map((l: any) => {
        const hist = logsPorLead.get(l.id) ?? [];
        const msg = `Olá ${l.nome}, aqui é da oficina. Podemos falar sobre seu interesse?`;
        const wa = waLink(l.telefone, msg);
        return (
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
              <input name="nome" defaultValue={l.nome} placeholder="Nome" required />
              <input name="telefone" defaultValue={l.telefone || ''} placeholder="Telefone" />
              <input name="origem" defaultValue={l.origem || ''} placeholder="Origem" />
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
                Salvar
              </button>
            </form>
            <div className="row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
              {wa && (
                <a className="btn sm g" href={wa} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
              )}
              <form action={logContato}>
                <input type="hidden" name="lead_id" value={l.id} />
                <input type="hidden" name="canal" value="whatsapp" />
                <input type="hidden" name="motivo" value="contato_lead" />
                <input type="hidden" name="texto" value={msg} />
                <button className="btn sm" type="submit">
                  Marcar contatado
                </button>
              </form>
              <form action={converterLead}>
                <input type="hidden" name="id" value={l.id} />
                <label className="s">
                  <input type="checkbox" name="abrir_os" style={{ width: 'auto' }} /> Abrir OS
                </label>
                <button className="btn sm" type="submit">
                  Converter em cliente
                </button>
              </form>
              <form action={excluirLead}>
                <input type="hidden" name="id" value={l.id} />
                <button className="btn sm" type="submit">
                  Excluir
                </button>
              </form>
            </div>
            {hist.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary className="s">{hist.length} contato(s)</summary>
                {hist.map((h: any) => (
                  <div key={h.id} className="s">
                    {h.criado_em?.slice?.(0, 16)} · {h.canal} · {h.motivo} {h.texto ? `— ${h.texto}` : ''}
                  </div>
                ))}
              </details>
            )}
          </div>
        );
      })}

      <h3>Lembretes de manutenção ({avisoDias} dias) — com autorização</h3>
      <p className="s">
        Só lista quem aceitou marketing. Km estimado com {kmDia} km/dia. Regras precisam de serviço vinculado.
      </p>
      {lembretesOk.length === 0 && (
        <p className="s">Nenhum lembrete autorizado no período (ou regras sem serviço / sem OS paga).</p>
      )}
      {lembretesOk.slice(0, 40).map((r: any, i: number) => {
        const msg = `Olá ${r.cliente}, lembrete: ${r.regra} do veículo ${r.placa} (${r.situacao}). Podemos agendar?`;
        const wa = waLink(r.telefone, msg);
        return (
          <div key={i} className="card">
            <div className="row">
              <div className="sp">
                <b>
                  {r.cliente} · {r.placa}
                </b>
                <div className="s">
                  {r.regra} · vence {r.vence_em || '—'} · {r.situacao} · km~{r.km_estimado ?? '—'}
                </div>
              </div>
              <span className={'pill' + (r.situacao === 'vencido' ? ' warn' : '')}>{r.situacao}</span>
            </div>
            <div className="row" style={{ marginTop: 8, gap: 8 }}>
              {wa && (
                <a className="btn sm g" href={wa} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
              )}
              <form action={logContato}>
                <input type="hidden" name="cliente_id" value={r.cliente_id} />
                <input type="hidden" name="canal" value="whatsapp" />
                <input type="hidden" name="motivo" value="lembrete" />
                <input type="hidden" name="texto" value={msg} />
                <button className="btn sm" type="submit">
                  Já contatado
                </button>
              </form>
            </div>
          </div>
        );
      })}

      {lembretesSemAceite.length > 0 && (
        <>
          <h3>Lembretes sem autorização de contato ({lembretesSemAceite.length})</h3>
          <p className="s">Não dispare mensagem. Atualize o aceite no cadastro do cliente se houver consentimento.</p>
          {lembretesSemAceite.slice(0, 15).map((r: any, i: number) => (
            <div key={i} className="card">
              <b>
                {r.cliente} · {r.placa}
              </b>
              <div className="s">
                {r.regra} · {r.situacao} · <span className="pill warn">sem aceite</span>
              </div>
            </div>
          ))}
        </>
      )}

      <h3>Clientes inativos (reativação · {reativarDias} dias)</h3>
      <p className="s">Somente com aceite de marketing (filtro no banco).</p>
      {inativos.length === 0 && <p className="s">Nenhum inativo no critério atual.</p>}
      {inativos.slice(0, 25).map((c: any) => {
        const msg = `Olá ${c.nome}, faz um tempo que não vemos o ${c.placa || 'seu veículo'}. Que tal uma revisão?`;
        const wa = waLink(c.telefone, msg);
        return (
          <div key={c.cliente_id} className="card">
            <b>{c.nome}</b>
            <div className="s">
              {c.telefone || ''} · última visita {c.ultima_visita || '—'} · {c.placa || ''} {c.modelo || ''}
            </div>
            <div className="row" style={{ marginTop: 8, gap: 8 }}>
              {wa && (
                <a className="btn sm g" href={wa} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
              )}
              <form action={logContato}>
                <input type="hidden" name="cliente_id" value={c.cliente_id} />
                <input type="hidden" name="canal" value="whatsapp" />
                <input type="hidden" name="motivo" value="reativacao" />
                <input type="hidden" name="texto" value={msg} />
                <button className="btn sm" type="submit">
                  Já contatado
                </button>
              </form>
            </div>
          </div>
        );
      })}

      <div className="card">
        <h3>Regras de lembrete</h3>
        <p className="s">
          O serviço é obrigatório: o cálculo usa a última OS paga que contém esse serviço no veículo.
        </p>
        <form action={novaRegra}>
          <input name="nome" placeholder="Nome da regra (ex.: Troca de óleo)" required />
          <select name="servico_id" required defaultValue="">
            <option value="" disabled>
              Serviço vinculado *
            </option>
            {(servicos ?? []).map((sv: any) => (
              <option key={sv.id} value={sv.id}>
                {sv.categoria} — {sv.nome}
              </option>
            ))}
          </select>
          <div className="grid3">
            <input name="meses" type="number" placeholder="Meses" />
            <input name="km" type="number" placeholder="Km" />
          </div>
          <button className="btn" type="submit">
            Criar regra
          </button>
        </form>

        {(regras ?? []).map((r: any) => (
          <div key={r.id} className="card" style={{ marginTop: 8 }}>
            <form action={atualizarRegra}>
              <input type="hidden" name="id" value={r.id} />
              <input name="nome" defaultValue={r.nome} required />
              <select name="servico_id" defaultValue={r.servico_id || ''} required>
                <option value="" disabled>
                  Serviço
                </option>
                {(servicos ?? []).map((sv: any) => (
                  <option key={sv.id} value={sv.id}>
                    {sv.categoria} — {sv.nome}
                  </option>
                ))}
              </select>
              <div className="grid3">
                <input name="meses" type="number" defaultValue={r.meses ?? ''} placeholder="Meses" />
                <input name="km" type="number" defaultValue={r.km ?? ''} placeholder="Km" />
              </div>
              <label className="s">
                <input type="checkbox" name="ativo" defaultChecked={r.ativo} style={{ width: 'auto' }} /> Ativa
              </label>
              <button className="btn sm" type="submit">
                Salvar regra
              </button>
            </form>
            <form action={excluirRegra} style={{ marginTop: 4 }}>
              <input type="hidden" name="id" value={r.id} />
              <button className="btn sm" type="submit">
                Excluir
              </button>
            </form>
            <div className="s">
              Serviço atual: {(r.servicos as any)?.nome || r.servico_id || 'nenhum'}{' '}
              <span className={'pill' + (r.ativo ? ' ok' : '')}>{r.ativo ? 'ativa' : 'off'}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
