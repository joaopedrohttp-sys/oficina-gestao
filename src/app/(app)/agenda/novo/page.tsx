import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ctx } from '@/lib/supabase';
import { hojeISO, paraUTC } from '@/lib/tempo';

async function agendar(fd: FormData) {
  'use server';
  const { s, m } = await ctx();
  const c = String(fd.get('c')), v = String(fd.get('v') || '');
  const data = String(fd.get('data')), h = String(fd.get('hora'));
  const volta = (msg: string) => redirect(`/agenda/novo?c=${c}&v=${v}&d=${data}&erro=${encodeURIComponent(msg)}`);
  const inicio = paraUTC(data, h);
  if (isNaN(inicio.getTime())) return volta('Data ou horário inválido.');
  const fim = new Date(inicio.getTime() + Number(fd.get('duracao') || 60) * 60000);
  const { error } = await s.from('agenda').insert({
    empresa_id: m.empresa_id, cliente_id: c, veiculo_id: v || null, mecanico_id: fd.get('mecanico_id') || null,
    inicio: inicio.toISOString(), fim: fim.toISOString(), observacao: fd.get('obs') || null,
  });
  if (error) return volta(error.code === '23P01' ? 'Esse mecânico já tem um agendamento nesse horário. Escolha outro horário ou outro mecânico.' : error.message);
  redirect('/agenda?d=' + data);
}

export default async function Novo({ searchParams }: { searchParams: Promise<{ q?: string; c?: string; v?: string; d?: string; erro?: string }> }) {
  const { q = '', c, v, d, erro } = await searchParams;
  const { s, m } = await ctx();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? (d as string) : hojeISO();

  if (!c) {
    const { data: linhas } = q ? await s.rpc('buscar_clientes', { emp: m.empresa_id, q }) : { data: [] as any[] };
    return (
      <>
        <h2>Novo agendamento</h2>
        <p className="s">Primeiro, ache o cliente por nome, CPF, telefone ou placa.</p>
        <form><input name="q" defaultValue={q} placeholder="Nome, CPF, telefone ou placa" aria-label="Buscar cliente" /><input type="hidden" name="d" value={dia} /></form>
        {q && (linhas ?? []).length === 0 && <p className="s">Nenhum cliente encontrado. Cadastre em Atendimento.</p>}
        {(linhas ?? []).map((l: any) => (
          <div className="card" key={l.cliente_id + (l.veiculo_id ?? '')}>
            <div className="row"><div className="sp"><h3>{l.nome}</h3><span className="s">{l.modelo} {l.placa}</span></div>
              <Link className="btn sm" href={`/agenda/novo?c=${l.cliente_id}&v=${l.veiculo_id ?? ''}&d=${dia}`}>Agendar</Link></div>
          </div>
        ))}
      </>
    );
  }

  const { data: cli } = await s.from('clientes').select('nome').eq('id', c).single();
  const { data: vei } = v ? await s.from('veiculos').select('placa,modelo').eq('id', v).single() : { data: null as any };
  const { data: mecs } = await s.from('mecanicos').select('id,nome').eq('ativo', true).order('nome');
  return (
    <>
      <h2>Novo agendamento</h2>
      <div className="card tag"><h3>{cli?.nome}</h3><span className="s">{vei ? `${vei.modelo} ${vei.placa}` : 'Sem veículo'}</span></div>
      {erro && <p className="err" role="alert">{erro}</p>}
      <form action={agendar} className="card">
        <input type="hidden" name="c" value={c} /><input type="hidden" name="v" value={v ?? ''} />
        <label className="s">Data</label><input type="date" name="data" defaultValue={dia} required />
        <label className="s">Horário de entrada</label><input type="time" name="hora" defaultValue="08:00" required />
        <label className="s">Duração prevista</label>
        <select name="duracao" defaultValue="60"><option value="30">30 minutos</option><option value="60">1 hora</option><option value="90">1h30</option><option value="120">2 horas</option><option value="180">3 horas</option><option value="240">4 horas</option></select>
        <label className="s">Mecânico</label>
        <select name="mecanico_id"><option value="">A definir</option>{(mecs ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <input name="obs" placeholder="Observação (ex.: barulho na suspensão)" />
        <button className="btn">Agendar</button>
      </form>
    </>
  );
}
