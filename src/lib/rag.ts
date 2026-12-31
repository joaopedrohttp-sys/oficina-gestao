/**
 * RAG / contexto da oficina.
 * Fase 1: regras locais + base de conhecimento.
 * Fase 2: LLM quando AI_API_KEY está definida (xAI Grok / OpenAI-compatible).
 */

export type FatoConhecimento = {
  id?: string;
  tipo: string;
  titulo?: string | null;
  conteudo: string;
  fonte?: string | null;
};

export type ContextoOficina = {
  leads_abertos?: number;
  leads_por_status?: Record<string, number>;
  clientes_total?: number;
  os_abertas?: number;
  os_prontas?: number;
  fatos_ativos?: number;
};

export type SugestaoCRM = {
  id: string;
  prioridade: 'alta' | 'media' | 'baixa';
  titulo: string;
  detalhe: string;
  acaoHref?: string;
};

export type RespostaAssistente = {
  texto: string;
  fonte: 'llm' | 'local';
  modelo?: string;
  erro?: string;
};

export function gerarSugestoesOperacionais(opts: {
  contexto: ContextoOficina;
  lembretesCount: number;
  inativosCount: number;
  leadsParados: number;
}): SugestaoCRM[] {
  const s: SugestaoCRM[] = [];
  const { contexto, lembretesCount, inativosCount, leadsParados } = opts;

  if ((contexto.os_prontas ?? 0) > 0) {
    s.push({
      id: 'os-prontas',
      prioridade: 'alta',
      titulo: `${contexto.os_prontas} OS pronta(s) aguardando entrega/pagamento`,
      detalhe: 'Priorize fechamento e cobrança para liberar fluxo de caixa.',
      acaoHref: '/financeiro',
    });
  }

  if (lembretesCount > 0) {
    s.push({
      id: 'lembretes',
      prioridade: 'alta',
      titulo: `${lembretesCount} manutenção(ões) no radar`,
      detalhe: 'Contatar clientes com aceite de marketing para agendar.',
      acaoHref: '/crm',
    });
  }

  if (leadsParados > 0) {
    s.push({
      id: 'leads-parados',
      prioridade: 'media',
      titulo: `${leadsParados} lead(s) sem próxima ação`,
      detalhe: 'Defina data de retorno ou mova status para não perder oportunidade.',
      acaoHref: '/crm',
    });
  }

  if (inativosCount > 0) {
    s.push({
      id: 'inativos',
      prioridade: 'media',
      titulo: `${inativosCount} cliente(s) inativo(s) com aceite de contato`,
      detalhe: 'Campanha de reativação costuma recuperar agenda.',
      acaoHref: '/crm',
    });
  }

  if ((contexto.leads_abertos ?? 0) === 0 && (contexto.clientes_total ?? 0) > 0) {
    s.push({
      id: 'pipeline',
      prioridade: 'baixa',
      titulo: 'Pipeline de leads vazio',
      detalhe: 'Registre indicações e orçamentos em aberto no CRM.',
      acaoHref: '/crm',
    });
  }

  if ((contexto.fatos_ativos ?? 0) === 0) {
    s.push({
      id: 'conhecimento',
      prioridade: 'baixa',
      titulo: 'Base de conhecimento da oficina vazia',
      detalhe: 'Cadastre fatos (horário, especialidade, garantia) para a IA aprender o jeito da casa.',
      acaoHref: '/crm',
    });
  }

  const ordem = { alta: 0, media: 1, baixa: 2 };
  return s.sort((a, b) => ordem[a.prioridade] - ordem[b.prioridade]);
}

export function montarPromptContexto(
  contexto: ContextoOficina,
  fatos: FatoConhecimento[],
  sugestoes: SugestaoCRM[],
  pergunta?: string
): string {
  const linhas: string[] = [
    '## Métricas operacionais',
    `- Clientes cadastrados: ${contexto.clientes_total ?? 0}`,
    `- Leads abertos: ${contexto.leads_abertos ?? 0}`,
    `- Leads por status: ${JSON.stringify(contexto.leads_por_status ?? {})}`,
    `- OS em andamento: ${contexto.os_abertas ?? 0}`,
    `- OS prontas: ${contexto.os_prontas ?? 0}`,
    '',
    '## Sugestões já calculadas pelo sistema',
  ];

  if (sugestoes.length === 0) {
    linhas.push('(nenhuma prioridade crítica no momento)');
  } else {
    sugestoes.forEach((s, i) => {
      linhas.push(`${i + 1}. [${s.prioridade}] ${s.titulo} — ${s.detalhe}`);
    });
  }

  linhas.push('', '## Conhecimento da empresa (fatos cadastrados)');
  if (fatos.length === 0) {
    linhas.push('(nenhum fato cadastrado)');
  } else {
    fatos.forEach((f, i) => {
      linhas.push(`${i + 1}. [${f.tipo}] ${f.titulo ? f.titulo + ': ' : ''}${f.conteudo}`);
    });
  }

  if (pergunta?.trim()) {
    linhas.push('', '## Pergunta do usuário', pergunta.trim());
  }

  return linhas.join('\n');
}

function respostaLocal(opts: {
  contexto: ContextoOficina;
  fatos: FatoConhecimento[];
  pergunta: string;
  sugestoes: SugestaoCRM[];
}): string {
  const q = opts.pergunta.trim().toLowerCase();
  const { contexto, fatos, sugestoes } = opts;

  // Ordem importa: cliente antes de OS (evita confusão com "oficina")
  if (/\bclientes?\b|\bcadastrados?\b/.test(q) && !/\bleads?\b/.test(q)) {
    return `Há ${contexto.clientes_total ?? 0} cliente(s) cadastrado(s) na base.`;
  }
  if (/\bleads?\b|pipeline|funil/.test(q)) {
    return `Há ${contexto.leads_abertos ?? 0} lead(s) em aberto. Por status: ${JSON.stringify(contexto.leads_por_status ?? {})}.`;
  }
  if (/\bos\b|ordens?|manuten|óleo|serviços? em andamento|prontas?/.test(q)) {
    return `OS em andamento: ${contexto.os_abertas ?? 0}. OS prontas: ${contexto.os_prontas ?? 0}.`;
  }
  if (/garantia|horário|horario|especialidade|política|politica|processo/.test(q) && fatos.length) {
    return fatos
      .slice(0, 5)
      .map((f) => `• ${f.titulo ? f.titulo + ': ' : ''}${f.conteudo}`)
      .join('\n');
  }

  if (sugestoes.length) {
    return [
      'Com base no momento da oficina, priorize:',
      ...sugestoes.slice(0, 3).map((s, i) => `${i + 1}. ${s.titulo} — ${s.detalhe}`),
      '',
      fatos.length
        ? `Há ${fatos.length} fato(s) na base de conhecimento.`
        : 'Cadastre fatos da oficina para respostas mais precisas.',
    ].join('\n');
  }

  return (
    'Não encontrei um atalho local para essa pergunta. ' +
    'Configure AI_API_KEY no servidor (Vercel) para respostas generativas, ' +
    'ou pergunte sobre clientes, leads, OS ou garantia.'
  );
}

function configLlm(): {
  key: string;
  baseUrl: string;
  model: string;
  provider: string;
} | null {
  const key = process.env.AI_API_KEY?.trim();
  if (!key) return null;

  const provider = (process.env.AI_PROVIDER || 'grok').toLowerCase();
  const model =
    process.env.AI_MODEL?.trim() ||
    (provider === 'openai' ? 'gpt-4o-mini' : 'grok-2-latest');

  const baseUrl = (
    process.env.AI_BASE_URL?.trim() ||
    (provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.x.ai/v1')
  ).replace(/\/$/, '');

  return { key, baseUrl, model, provider };
}

export function iaLlmDisponivel(): boolean {
  return !!process.env.AI_API_KEY?.trim();
}

async function chamarLlm(
  system: string,
  user: string,
  cfg: NonNullable<ReturnType<typeof configLlm>>
): Promise<string> {
  const url = `${cfg.baseUrl}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.key}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      max_tokens: 800,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('LLM retornou resposta vazia');
  return text;
}

const SYSTEM_PROMPT = `Você é o assistente operacional de uma oficina mecânica (SaaS multi-empresa).
Regras obrigatórias:
- Responda em português do Brasil, de forma objetiva.
- Use APENAS os números e fatos do contexto. Não invente.
- "Clientes cadastrados" é diferente de "OS" (ordens de serviço). Não troque um pelo outro.
- Se a pergunta for sobre quantidade de clientes, use exatamente o campo "Clientes cadastrados".
- Se faltar informação, diga o que cadastrar.
- Priorize ações concretas para o time.`;

export async function gerarRespostaAssistente(opts: {
  contexto: ContextoOficina;
  fatos: FatoConhecimento[];
  pergunta: string;
  sugestoes: SugestaoCRM[];
}): Promise<RespostaAssistente> {
  const cfg = configLlm();
  const contextoTxt = montarPromptContexto(opts.contexto, opts.fatos, opts.sugestoes, opts.pergunta);

  if (cfg) {
    try {
      const texto = await chamarLlm(SYSTEM_PROMPT, contextoTxt, cfg);
      return { texto, fonte: 'llm', modelo: cfg.model };
    } catch (e: any) {
      const local = respostaLocal(opts);
      return {
        texto: local + '\n\n(LLM indisponível: ' + (e?.message || 'erro') + ' — usei resposta local.)',
        fonte: 'local',
        erro: e?.message || 'erro llm',
      };
    }
  }

  return { texto: respostaLocal(opts), fonte: 'local' };
}
