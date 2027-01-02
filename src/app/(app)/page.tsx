import { redirect } from 'next/navigation';
import { ctx, detectar } from '@/lib/supabase';
import { hojeISO, limitesDia, hora } from '@/lib/tempo';
import { DOC_TIPOS, validarDocumento, type DocTipo } from '@/lib/documentos';

async function novoCliente(fd: FormData) {
  'use server';
  const { s, m } = await ctx();
  const tel = String(fd.get('telefone') || '').replace(/[^\d+]/g, '');
  const doc_tipo = String(fd.get('doc_tipo') || 'cpf') as DocTipo;
  const docRaw = String(fd.get('doc_num') || '');
  const v = validarDocumento(doc_tipo, docRaw);
  if (!v.ok) throw new Error(v.erro || 'Documento inválido');
  const { data: c, error } = await s
    .from('clientes')
    .insert({
      empresa_id: m.empresa_id,
      nome: fd.get('nome'),
      doc_tipo,
      doc_num: v.normalizado,
      telefone: tel,
      aceita_marketing: fd.get('mkt') === 'on',
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  const placa = String(fd.get('placa') || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (placa)
    await s.from('veiculos').insert({
      empresa_id: m.empresa_id,
      cliente_id: c.id,
      placa,
      modelo: fd.get('modelo'),
    });
  redirect('/?q=' + encodeURIComponent(String(fd.get('nome'))));
}

async function abrirOS(fd: FormData) {
  'use server';
  const { s, m } = await ctx();
  const { data, error } = await s
    .from('ordens')
    .insert({
      empresa_id: m.empresa_id,
      cliente_id: fd.get('cliente_id'),
      veiculo_id: fd.get('veiculo_id') || null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  redirect('/os/' + data.id);
}

function diaDe(q: string): [Date, Date] {
  const [d, mo, a] = q.split('/').map(Number);
  const ano = a ? (a < 100 ? 2000 + a : a) : Number(hojeISO().slice(0, 4));
  return limitesDia(`${ano}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const { s, m } = await ctx();
  const tipo = detectar(q);
  const [ini, fim] = tipo === 'data' ? diaDe(q.trim()) : limitesDia(hojeISO());
  const { data: agenda } = await s
    .from('agenda')
    .select('id,inicio,clientes(nome),veiculos(placa,modelo)')
    .gte('inicio', ini.toISOString())
    .lt('inicio', fim.toISOString())
    .order('inicio');
  const { data: linhas } =
    tipo === 'data' ? { data: [] as any[] } : await s.rpc('buscar_clientes', { emp: m.empresa_id, q });
  const grupos = new Map<string, any>();
  (linhas ?? []).forEach((l: any) => {
    const g = grupos.get(l.cliente_id) ?? { ...l, veiculos: [] };
    if (l.veiculo_id) g.veiculos.push(l);
    grupos.set(l.cliente_id, g);
  });
  return (
    <>
      <h2>Buscar cliente</h2>
      <p className="s">Uma busca só: nome, CPF/DNI/CI/RUC, telefone, placa ou data (dd/mm).</p>
      <form>
        <input name="q" defaultValue={q} placeholder="Digite o que você tem" aria-label="Busca única" />
        <p className="s">
          {tipo ? <span className="pill ok">Detectado: {tipo}</span> : 'Mostrando os clientes mais recentes.'}
        </p>
      </form>
      <h3>{tipo === 'data' ? 'Agenda do dia ' + q : 'Agenda de hoje'}</h3>
      {(agenda ?? []).length === 0 && <p className="s">Nenhum agendamento neste dia.</p>}
      {(agenda ?? []).map((a: any) => (
        <div className="card" key={a.id}>
          <b>{hora(a.inicio)}</b> {a.clientes?.nome}
          <br />
          <span className="s">
            {a.veiculos?.modelo} {a.veiculos?.placa}
          </span>
        </div>
      ))}
      {[...grupos.values()].map((g: any) => (
        <div className="card tag" key={g.cliente_id}>
          <h3>{g.nome}</h3>
          <p className="s">
            {(g.doc_tipo || '').toUpperCase()} {g.doc_num} · {g.telefone}
          </p>
          {g.veiculos.length === 0 && (
            <form action={abrirOS}>
              <input type="hidden" name="cliente_id" value={g.cliente_id} />
              <button className="btn sm">Abrir OS sem veículo</button>
            </form>
          )}
          {g.veiculos.map((v: any) => (
            <form action={abrirOS} className="item" key={v.veiculo_id}>
              <input type="hidden" name="cliente_id" value={g.cliente_id} />
              <input type="hidden" name="veiculo_id" value={v.veiculo_id} />
              <span className="sp">
                {v.modelo} <b>{v.placa}</b>
              </span>
              <button className="btn sm">Abrir OS</button>
            </form>
          ))}
        </div>
      ))}
      {tipo !== 'data' && grupos.size === 0 && q && <p className="s">Nenhum cliente encontrado. Cadastre abaixo.</p>}
      <h2>Novo cliente</h2>
      <form action={novoCliente} className="card">
        <input name="nome" placeholder="Nome completo" required />
        <select name="doc_tipo" aria-label="Tipo de documento" defaultValue="cpf">
          {DOC_TIPOS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
        <input name="doc_num" placeholder="Número do documento (BR / PY / AR)" required />
        <input
          name="telefone"
          placeholder="Telefone internacional, ex.: +5545999123456"
          pattern="\+\d{8,15}"
          title="Use o formato internacional, começando com +"
          required
        />
        <input name="placa" placeholder="Placa" />
        <input name="modelo" placeholder="Modelo do veículo" />
        <label className="s">
          <input type="checkbox" name="mkt" style={{ width: 'auto', marginRight: 8 }} />
          Cliente autoriza receber promoções e lembretes
        </label>
        <button className="btn">Cadastrar cliente</button>
      </form>
    </>
  );
}
