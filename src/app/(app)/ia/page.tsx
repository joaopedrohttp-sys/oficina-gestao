import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { exigir, brl } from '@/lib/supabase';
import { hojeISO, somaDias } from '@/lib/tempo';
import { perguntar, MODELO } from '@/lib/ia';
import { geocodificar, climaDaCidade } from '@/lib/clima';
import IaForm, { type Estado } from '@/components/IaForm';

const PAPEIS = ['master', 'admin', 'atendimento', 'financeiro'] as const;
const corta = (v: any, n = 200) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, n);

async function executar(recurso: string, system: string, usuario: string): Promise<Estado> {
  const { s, m } = await exigir(...PAPEIS);
  const { data: c, error } = await s.rpc('ia_consumir', { emp: m.empresa_id, recurso });
  if (error) return { erro: error.message };
  try {
    const r = await perguntar(system, usuario);
    await s.rpc('ia_fechar', { uso: c.uso, modelo: r.modelo || MODELO, tin: r.tin, tout: r.tout });
    return { texto: r.texto };
  } catch (e: any) {
    await s.rpc('ia_estornar', { uso: c.uso });
    return { erro: e.message };
  }
}

async function gerarMensagem(_: Estado, fd: FormData): Promise<Estado> {
  'use server';
  const sistema =
    'Você escreve mensagens curtas de WhatsApp para uma oficina mecânica no Brasil, em português do Brasil, com tom cordial e profissional. Use no máximo 3 frases e no máximo um emoji. Não invente preços, descontos, prazos nem promoções. Termine com uma pergunta simples. Use só os dados informados.';
  const usuario = `Motivo: ${corta(fd.get('motivo'), 60)}\nCliente: ${corta(fd.get('nome'), 40) || '(não informado)'}\nVeículo: ${corta(fd.get('veiculo'), 60) || '(não informado)'}\nDetalhe: ${corta(fd.get('detalhe'), 200) || '(nenhum)'}\nTom: ${corta(fd.get('tom'), 30)}`;
  return executar('mensagem', sistema, usuario);
}

async function gerarCampanhas(_: Estado, __: FormData): Promise<Estado> {
  'use server';
  const { s, m } = await exigir(...PAPEIS);
  const hoje = hojeISO();
  const { data: emp } = await s.from('empresas').select('cidade,lat,lon,reativar_dias,nome').eq('id', m.empresa_id).single();
  const { data: cal } = await s
    .from('calendario_sazonal')
    .select('nome,inicio,fim,tema')
    .gte('fim', hoje)
    .lte('inicio', somaDias(hoje, 90))
    .order('inicio');
  const { data: itens } = await s
    .from('ordem_itens')
    .select('descricao,preco,ordens!inner(paga_em)')
    .gte('ordens.paga_em', somaDias(hoje, -90) + 'T00:00:00-03:00')
    .limit(2000);
  const mapa = new Map<string, { n: number; v: number }>();
  (itens ?? []).forEach((i: any) => {
    const a = mapa.get(i.descricao) ?? { n: 0, v: 0 };
    a.n++;
    a.v += Number(i.preco);
    mapa.set(i.descricao, a);
  });
  const top = [...mapa.entries()]
    .sort((a, b) => b[1].v - a[1].v)
    .slice(0, 6)
    .map(([d, a]) => `${d}: ${a.n} serviços, ${brl(a.v)}`);
  let inativosCount = 0;
  try {
    const { data: inativos } = await s.rpc('clientes_inativos', {
      emp: m.empresa_id,
      dias: emp?.reativar_dias ?? 180,
    });
    inativosCount = (inativos ?? []).length;
  } catch {
    /* ok */
  }
  const clima =
    emp?.lat != null
      ? await climaDaCidade(Number(emp.lat), Number(emp.lon))
      : 'Cidade não configurada: sem previsão do tempo.';
  const sistema =
    'Você é consultor de marketing para oficinas mecânicas no Brasil. Proponha exatamente 3 campanhas para os próximos 60 dias, em português do Brasil, usando o calendário, o clima e os serviços que mais vendem. Para cada uma: nome, público, quando começar, oferta SEM inventar valores (faixa de desconto ou brinde para o dono decidir) e mensagem curta de WhatsApp. Não invente dados.';
  const usuario = `Hoje: ${hoje}\nOficina: ${corta(emp?.nome, 80)}\nCidade: ${corta(emp?.cidade, 60) || 'não informada'}\nClima: ${clima}\nCalendário: ${(cal ?? []).map((c: any) => `${c.nome} (${c.inicio} a ${c.fim}${c.tema ? ', ' + corta(c.tema, 80) : ''})`).join('; ') || 'nenhum evento'}\nTop serviços 90d: ${top.join('; ') || 'sem histórico'}\nInativos com aceite: ${inativosCount}`;
  return executar('campanha', sistema, usuario);
}

async function gerarCompras(_: Estado, __: FormData): Promise<Estado> {
  'use server';
  const { s, m } = await exigir(...PAPEIS);
  const { data: c } = await s.rpc('compras_sugeridas', { emp: m.empresa_id, dias: 60 });
  const { data: p } = await s.rpc('pecas_paradas', { emp: m.empresa_id, dias: 90 });
  if (!(c ?? []).length && !(p ?? []).length) return { erro: 'Não há peças a repor nem paradas para resumir.' };
  const sistema =
    'Você ajuda o financeiro de uma oficina mecânica no Brasil. Com os dados de estoque, escreva em português uma lista de compras da semana em ordem de prioridade, com quantidade sugerida e fornecedor de menor custo quando houver. Depois, em 2 ou 3 frases, comente o dinheiro parado. Use só os números informados.';
  const usuario = `A repor:\n${(c ?? []).map((x: any) => `- ${x.nome}: saldo ${Number(x.saldo)}, mín ${Number(x.estoque_min)}, consumo 60d ${Number(x.consumo)}, sugerido ${Number(x.sugerido)}, menor custo ${x.melhor_custo != null ? brl(x.melhor_custo) + ' (' + corta(x.melhor_fornecedor, 40) + ')' : 'sem histórico'}`).join('\n') || '(nada)'}\n\nParadas 90d:\n${(p ?? []).map((x: any) => `- ${x.nome}: saldo ${Number(x.saldo)}, parado ${brl(x.valor_parado)}`).join('\n') || '(nada)'}`;
  return executar('compras', sistema, usuario);
}

async function salvarCidade(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const nome = corta(fd.get('cidade'), 80);
  const g = nome ? await geocodificar(nome) : null;
  if (!g) throw new Error('Não encontrei essa cidade. Tente o nome completo, ex.: Foz do Iguaçu.');
  const { error } = await s.from('empresas').update({ cidade: g.nome, lat: g.lat, lon: g.lon }).eq('id', m.empresa_id);
  if (error) throw new Error(error.message);
  revalidatePath('/ia');
}

async function novoEvento(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const { error } = await s.from('calendario_sazonal').insert({
    empresa_id: m.empresa_id,
    nome: fd.get('nome'),
    inicio: fd.get('inicio'),
    fim: fd.get('fim'),
    tema: String(fd.get('tema') || '') || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath('/ia');
}

async function apagarEvento(fd: FormData) {
  'use server';
  const { s } = await exigir('master', 'admin');
  await s.from('calendario_sazonal').delete().eq('id', fd.get('id'));
  revalidatePath('/ia');
}

const ABAS: [string, string][] = [
  ['mensagem', 'Mensagem'],
  ['campanhas', 'Campanhas'],
  ['compras', 'Compras'],
];

export default async function IA({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba = 'mensagem' } = await searchParams;
  const { s, m } = await exigir(...PAPEIS);
  const { data: st } = await s.rpc('ia_status', { emp: m.empresa_id });
  const admin = ['master', 'admin'].includes(m.papel);

  const { data: emp } = await s.from('empresas').select('cidade').eq('id', m.empresa_id).single();
  const { data: cal } = await s.from('calendario_sazonal').select('*').gte('fim', hojeISO()).order('inicio');

  let compras: any[] = [];
  let paradas: any[] = [];
  if (aba === 'compras') {
    const { data: c } = await s.rpc('compras_sugeridas', { emp: m.empresa_id, dias: 60 });
    const { data: p } = await s.rpc('pecas_paradas', { emp: m.empresa_id, dias: 90 });
    compras = c ?? [];
    paradas = p ?? [];
  }
  const parado = paradas.reduce((a, x) => a + Number(x.valor_parado), 0);

  return (
    <>
      <h2>Assistente de IA</h2>
      <p className="s">
        {st && st.limite > 0
          ? `Uso neste mês: ${st.usados} de ${st.limite}.`
          : 'A IA não está incluída no plano desta oficina (limites.ia).'}{' '}
        A IA recebe dados agregados e o que você digitar. Não informe CPF nem telefone.
      </p>
      <div className="row" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
        {ABAS.map(([k, r]) => (
          <Link key={k} href={'/ia?aba=' + k} className={'btn sm' + (k === aba ? '' : ' g')}>
            {r}
          </Link>
        ))}
      </div>

      {aba === 'mensagem' && (
        <IaForm action={gerarMensagem} rotulo="Sugerir mensagem">
          <select name="motivo" aria-label="Motivo">
            <option>Lembrete de manutenção</option>
            <option>Reativação de cliente que sumiu</option>
            <option>Orçamento aguardando resposta</option>
            <option>Pós-serviço e pedido de avaliação</option>
            <option>Convite para evento ou promoção</option>
          </select>
          <input name="nome" placeholder="Primeiro nome do cliente" maxLength={40} />
          <input name="veiculo" placeholder="Veículo (ex.: Gol 1.6)" maxLength={60} />
          <input name="detalhe" placeholder="Detalhe" maxLength={200} />
          <select name="tom" aria-label="Tom">
            <option>Cordial</option>
            <option>Direto e curto</option>
            <option>Descontraído</option>
          </select>
        </IaForm>
      )}

      {aba === 'campanhas' && (
        <>
          <p className="s">
            Cruza calendário sazonal, clima da cidade e serviços que mais vendem para sugerir 3 campanhas.
          </p>
          <IaForm action={gerarCampanhas} rotulo="Sugerir campanhas" />
          {admin && (
            <>
              <h3>Cidade (previsão do tempo)</h3>
              <form action={salvarCidade} className="card">
                <input name="cidade" defaultValue={emp?.cidade ?? ''} placeholder="Ex.: Foz do Iguaçu" required />
                <button className="btn g" type="submit">
                  Salvar cidade
                </button>
              </form>
            </>
          )}
          <h3>Calendário sazonal</h3>
          <div className="card">
            {(cal ?? []).length === 0 && <p className="s">Nenhum evento.</p>}
            {(cal ?? []).map((c: any) => (
              <div className="item" key={c.id}>
                <span className="sp">
                  {c.nome}
                  <br />
                  <span className="s">
                    {c.inicio} a {c.fim}
                    {c.tema ? ' · ' + c.tema : ''}
                  </span>
                </span>
                {admin && (
                  <form action={apagarEvento}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn g sm" type="submit" aria-label="Apagar">
                      ×
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
          {admin && (
            <form action={novoEvento} className="card">
              <input name="nome" placeholder="Nome (ex.: Férias de julho)" required />
              <label className="s">Início</label>
              <input type="date" name="inicio" required />
              <label className="s">Fim</label>
              <input type="date" name="fim" required />
              <input name="tema" placeholder="Tema (opcional)" />
              <button className="btn g" type="submit">
                Adicionar ao calendário
              </button>
            </form>
          )}
        </>
      )}

      {aba === 'compras' && (
        <>
          <p className="s">Tabelas calculadas pelo sistema; a IA só resume a lista de compras.</p>
          <h3>Para repor ({compras.length})</h3>
          <div className="card">
            {compras.length === 0 && <p className="s">Nada a repor agora.</p>}
            {compras.map((x: any) => (
              <div className="item" key={x.peca_id}>
                <span className="sp">
                  {x.nome}
                  <br />
                  <span className="s">
                    saldo {Number(x.saldo)} · mín {Number(x.estoque_min)} · saiu {Number(x.consumo)} em 60d
                    {x.melhor_custo != null
                      ? ` · menor custo ${brl(x.melhor_custo)} (${x.melhor_fornecedor})`
                      : ''}
                  </span>
                </span>
                <span className="pill warn">comprar {Number(x.sugerido)}</span>
              </div>
            ))}
          </div>
          <h3>
            Paradas 90d ({paradas.length}, {brl(parado)})
          </h3>
          <div className="card">
            {paradas.length === 0 && <p className="s">Nenhuma peça parada.</p>}
            {paradas.map((x: any) => (
              <div className="item" key={x.peca_id}>
                <span className="sp">
                  {x.nome}
                  <br />
                  <span className="s">
                    saldo {Number(x.saldo)} · última saída {x.ultima_saida ?? 'nunca'}
                  </span>
                </span>
                <b>{brl(x.valor_parado)}</b>
              </div>
            ))}
          </div>
          <IaForm action={gerarCompras} rotulo="Resumir lista de compras com IA" />
        </>
      )}
    </>
  );
}
