import { revalidatePath } from 'next/cache';
import { exigir } from '@/lib/supabase';
import { lerBackupXml } from '@/lib/import-legado';
import { validarDocumento, type DocTipo } from '@/lib/documentos';

async function importarXml(fd: FormData) {
  'use server';
  const { s, m } = await exigir('master', 'admin');
  const file = fd.get('xml') as File | null;
  if (!file?.size) throw new Error('Selecione um arquivo XML.');

  const xml = await file.text();
  const backup = lerBackupXml(xml);

  let clientesOk = 0;
  let veiculosOk = 0;
  let ordensOk = 0;
  let ignorados = 0;
  const avisos = [...backup.avisos];

  const { data: imp, error: eImp } = await s
    .from('importacoes_legado')
    .insert({
      empresa_id: m.empresa_id,
      arquivo_nome: file.name,
      status: 'processando',
      resumo: {},
      avisos: backup.avisos,
    })
    .select('id')
    .single();
  if (eImp) throw new Error(eImp.message);

  // mapa externo/nome -> id cliente
  const mapCliente = new Map<string, string>();

  for (const c of backup.clientes) {
    let doc_tipo = (c.doc_tipo || 'outro') as DocTipo;
    let doc_num = c.doc_num || null;
    if (doc_num) {
      const v = validarDocumento(doc_tipo, doc_num);
      if (!v.ok) {
        avisos.push(`${c.nome}: ${v.erro} — importado como outro`);
        doc_tipo = 'outro';
      } else {
        doc_num = v.normalizado;
      }
    }

    // evita duplicar por documento ou nome+telefone
    let existing: { id: string } | null = null;
    if (doc_num) {
      const { data } = await s
        .from('clientes')
        .select('id')
        .eq('empresa_id', m.empresa_id)
        .eq('doc_num', doc_num)
        .maybeSingle();
      existing = data;
    }
    if (!existing) {
      const { data } = await s
        .from('clientes')
        .select('id')
        .eq('empresa_id', m.empresa_id)
        .ilike('nome', c.nome)
        .limit(1)
        .maybeSingle();
      existing = data;
    }

    let clienteId = existing?.id;
    if (!clienteId) {
      const { data: novo, error } = await s
        .from('clientes')
        .insert({
          empresa_id: m.empresa_id,
          nome: c.nome,
          doc_tipo,
          doc_num,
          telefone: c.telefone || null,
          email: c.email || null,
          aceita_marketing: !!c.aceita_marketing,
        })
        .select('id')
        .single();
      if (error) {
        avisos.push(`Cliente ${c.nome}: ${error.message}`);
        ignorados++;
        continue;
      }
      clienteId = novo.id;
      clientesOk++;
    } else {
      avisos.push(`Cliente já existia: ${c.nome} (reutilizado)`);
    }

    mapCliente.set(c.nome.toLowerCase(), clienteId);
    if (c.externo_id) mapCliente.set(c.externo_id, clienteId);
    if (doc_num) mapCliente.set(doc_num, clienteId);

    for (const v of c.veiculos ?? []) {
      const { data: placaEx } = await s
        .from('veiculos')
        .select('id')
        .eq('empresa_id', m.empresa_id)
        .eq('placa', v.placa)
        .maybeSingle();
      if (placaEx) {
        avisos.push(`Placa ${v.placa} já cadastrada — ignorada`);
        continue;
      }
      const { error } = await s.from('veiculos').insert({
        empresa_id: m.empresa_id,
        cliente_id: clienteId,
        placa: v.placa,
        marca: v.marca || null,
        modelo: v.modelo || null,
        ano: v.ano ?? null,
        km: v.km ?? null,
      });
      if (error) avisos.push(`Veículo ${v.placa}: ${error.message}`);
      else veiculosOk++;
    }
  }

  for (const o of backup.ordens) {
    let clienteId =
      (o.cliente_nome && mapCliente.get(o.cliente_nome.toLowerCase())) ||
      (o.cliente_doc && mapCliente.get(o.cliente_doc.replace(/\D/g, '')));

    if (!clienteId && o.cliente_nome) {
      const { data: novo, error } = await s
        .from('clientes')
        .insert({
          empresa_id: m.empresa_id,
          nome: o.cliente_nome,
          doc_tipo: 'outro',
          doc_num: o.cliente_doc || null,
        })
        .select('id')
        .single();
      if (error) {
        avisos.push(`OS sem cliente (${o.cliente_nome}): ${error.message}`);
        ignorados++;
        continue;
      }
      clienteId = novo.id;
      clientesOk++;
      mapCliente.set(o.cliente_nome.toLowerCase(), clienteId);
    }

    if (!clienteId) {
      avisos.push(`OS ignorada: cliente não identificado`);
      ignorados++;
      continue;
    }

    let veiculoId: string | null = null;
    if (o.placa) {
      const { data: ve } = await s
        .from('veiculos')
        .select('id')
        .eq('empresa_id', m.empresa_id)
        .eq('placa', o.placa)
        .maybeSingle();
      veiculoId = ve?.id ?? null;
      if (!veiculoId) {
        const { data: nv } = await s
          .from('veiculos')
          .insert({ empresa_id: m.empresa_id, cliente_id: clienteId, placa: o.placa })
          .select('id')
          .single();
        veiculoId = nv?.id ?? null;
        if (veiculoId) veiculosOk++;
      }
    }

    const statusMap: Record<string, string> = {
      aberta: 'aberta',
      orcamento: 'orcamento',
      em_servico: 'em_servico',
      pronta: 'pronta',
      entregue: 'entregue',
      fechada: 'entregue',
      finalizada: 'entregue',
    };
    const st = statusMap[(o.status || 'entregue').toLowerCase()] || 'entregue';

    const { data: ordem, error: eOrd } = await s
      .from('ordens')
      .insert({
        empresa_id: m.empresa_id,
        cliente_id: clienteId,
        veiculo_id: veiculoId,
        status: st,
      })
      .select('id')
      .single();
    if (eOrd) {
      avisos.push(`OS: ${eOrd.message}`);
      ignorados++;
      continue;
    }
    ordensOk++;

    for (const it of o.itens ?? []) {
      await s.from('ordem_itens').insert({
        empresa_id: m.empresa_id,
        ordem_id: ordem.id,
        descricao: it.descricao,
        preco: it.preco,
      });
    }
  }

  const status =
    ignorados > 0 && clientesOk + veiculosOk + ordensOk > 0
      ? 'parcial'
      : ignorados > 0 && clientesOk + veiculosOk + ordensOk === 0
        ? 'erro'
        : 'concluida';

  const resumo = { clientesOk, veiculosOk, ordensOk, ignorados };
  await s
    .from('importacoes_legado')
    .update({ status, resumo, avisos })
    .eq('id', imp.id);

  revalidatePath('/importacao');
}

export default async function ImportacaoPage() {
  const { s } = await exigir('master', 'admin');
  const { data: hist } = await s
    .from('importacoes_legado')
    .select('id,arquivo_nome,status,resumo,avisos,criado_em')
    .order('criado_em', { ascending: false })
    .limit(15);

  return (
    <>
      <h2>Importação legada (XML)</h2>
      <p className="s">
        Importa clientes, veículos e OS de sistemas antigos via XML. Dados existentes (mesmo documento ou placa) são
        reutilizados — sem duplicar. Campos faltantes geram aviso, não bloqueiam o restante.
      </p>

      <div className="card tag">
        <h3>Enviar XML</h3>
        <p className="s">
          Exemplo de estrutura: {'<'}oficina{'>'} {'<'}clientes{'>'} {'<'}cliente{'>'}... {'<'}/oficina{'>'}. Também
          aceita {'<'}backup{'>'} / {'<'}export{'>'}.
        </p>
        <form action={importarXml}>
          <input type="file" name="xml" accept=".xml,text/xml,application/xml" required />
          <button className="btn" type="submit">
            Importar sem perda (merge)
          </button>
        </form>
      </div>

      <h3>Histórico</h3>
      {(hist ?? []).length === 0 && <p className="s">Nenhuma importação ainda.</p>}
      {(hist ?? []).map((h: any) => (
        <div key={h.id} className="card">
          <div className="row">
            <div className="sp">
              <b>{h.arquivo_nome || 'XML'}</b>
              <div className="s">{h.criado_em}</div>
            </div>
            <span className={'pill' + (h.status === 'concluida' ? ' ok' : h.status === 'erro' ? ' warn' : '')}>
              {h.status}
            </span>
          </div>
          {h.resumo && (
            <div className="s">
              clientes +{h.resumo.clientesOk ?? 0} · veículos +{h.resumo.veiculosOk ?? 0} · OS +{h.resumo.ordensOk ?? 0} ·
              ignorados {h.resumo.ignorados ?? 0}
            </div>
          )}
          {Array.isArray(h.avisos) && h.avisos.length > 0 && (
            <details>
              <summary className="s">{h.avisos.length} aviso(s)</summary>
              <ul className="s">
                {h.avisos.slice(0, 30).map((a: string, i: number) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ))}
    </>
  );
}
