/**
 * RAG / contexto da oficina — fase 1.
 * Monta conhecimento operacional para o assistente.
 * LLM externo (Grok, etc.) pluga em gerarRespostaAssistente quando houver AI_API_KEY.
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

/** Regras determinísticas — funcionam sem API de IA. */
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
      titulo: `${lembretesCount} manutenção(ões) no radar (30 dias)`,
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
      detalhe: 'Campanha de reativação (revisão / alinhamento) costuma recuperar agenda.',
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
      detalhe: 'Cadastre fatos (horário, especialidade, política de garantia) para a IA aprender o jeito da casa.',
      acaoHref: '/crm',
    });
  }

  const ordem = { alta: 0, media: 1, baixa: 2 };
  return s.sort((a, b) => ordem[a.prioridade] - ordem[b.prioridade]);
}

/** Texto de contexto para futuro LLM (RAG prompt). */
export function montarPromptContexto(
  contexto: ContextoOficina,
  fatos: FatoConhecimento[],
  pergunta?: string
): string {
  const linhas: string[] = [
    'Você é o assistente operacional de uma oficina mecânica.',
    'Use apenas os dados abaixo. Se não souber, diga que falta informação.',
    '',
    '## Métricas',
    `- Clientes: ${contexto.clientes_total ?? 0}`,
    `- Leads abertos: ${contexto.leads_abertos ?? 0}`,
    `- OS abertas: ${contexto.os_abertas ?? 0}`,
    `- OS prontas: ${contexto.os_prontas ?? 0}`,
    `- Leads por status: ${JSON.stringify(contexto.leads_por_status ?? {})}`,
    '',
    '## Conhecimento da empresa',
  ];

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

/**
 * Fase 1: resposta local sem provedor externo.
 * Quando AI_API_KEY existir, trocar o corpo por chamada ao provedor.
 */
export async function gerarRespostaAssistente(opts: {
  contexto: ContextoOficina;
  fatos: FatoConhecimento[];
  pergunta: string;
  sugestoes: SugestaoCRM[];
}): Promise<string> {
  const q = opts.pergunta.trim().toLowerCase();
  const { contexto, fatos, sugestoes } = opts;

  // Atalhos determinísticos
  if (/lead|pipeline|funil/.test(q)) {
    return `Há ${contexto.leads_abertos ?? 0} lead(s) em aberto. Status: ${JSON.stringify(contexto.leads_por_status ?? {})}.`;
  }
  if (/os|ordem|oficina|serviço|servico/.test(q)) {
    return `OS em andamento: ${contexto.os_abertas ?? 0}. Prontas: ${contexto.os_prontas ?? 0}.`;
  }
  if (/cliente/.test(q)) {
    return `Base com ${contexto.clientes_total ?? 0} cliente(s) cadastrado(s).`;
  }
  if (/garantia|horário|horario|especialidade|política|politica/.test(q) && fatos.length) {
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
    montarPromptContexto(contexto, fatos, opts.pergunta).slice(0, 500) +
    '\n\n(Assistente local — conecte AI_API_KEY para respostas generativas.)'
  );
}
