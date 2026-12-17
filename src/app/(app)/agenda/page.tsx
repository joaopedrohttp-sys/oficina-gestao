import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ctx } from '@/lib/supabase';
import { hojeISO, somaDias, limitesDia, hora, dataBR } from '@/lib/tempo';

async function mudar(fd: FormData) {
  'use server';
  const { s } = await ctx();
  await s.from('agenda').update({ status: fd.get('status') }).eq('id', fd.get('id'));
  revalidatePath('/agenda');
}
async function abrirOS(fd: FormData) {
  'use server';
  const { s } = await ctx();
  const { data, error } = await s.rpc('abrir_os_da_agenda', { ag: fd.get('id') });
  if (error) throw new Error(error.message);
  redirect('/os/' + data);
}

const COR: Record<string, string> = { agendado: '', confirmado: 'ok', concluido: 'ok', cancelado: 'warn', faltou: 'warn' };
const ROT: Record<string, string> = { agendado: 'Agendado', confirmado: 'Confirmado', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' };

export default async function Agenda({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { d } = await searchParams;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? (d as string) : hojeISO();
  const { s } = await ctx();
  const [ini, fim] = limitesDia(dia);
  const { data: itens } = await s.from('agenda')
    .select('id,inicio,fim,status,observacao,ordem_id,clientes(nome,telefone),veiculos(placa,modelo),mecanicos(nome)')
    .gte('inicio', ini.toISOString()).lt('inicio', fim.toISOString()).order('inicio');
  const btn = (id: string, status: string, rot: string, g = true) => (
    <form action={mudar} key={status}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><button className={'btn sm' + (g ? ' g' : '')}>{rot}</button></form>
  );
  return (
    <>
      <h2>Agenda</h2>
      <div className="row" style={{ marginBottom: 10 }}>
        <Link className="btn g sm" href={'/agenda?d=' + somaDias(dia, -1)}>‹ Dia anterior</Link>
        <span className="sp" style={{ textAlign: 'center', fontWeight: 600 }}>{dataBR(dia)}</span>
        <Link className="btn g sm" href={'/agenda?d=' + somaDias(dia, 1)}>Próximo ›</Link>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <Link className="btn sm" href={'/agenda/novo?d=' + dia}>Novo agendamento</Link>
        {dia !== hojeISO() && <Link className="btn g sm" href="/agenda">Hoje</Link>}
      </div>
      {(itens ?? []).length === 0 && <p className="s">Nenhum agendamento neste dia.</p>}
      {(itens ?? []).map((a: any) => {
        const aberto = a.status === 'agendado' || a.status === 'confirmado';
        return (
          <div className="card tag" key={a.id}>
            <div className="row">
              <div className="sp"><h3>{hora(a.inicio)} às {hora(a.fim)}: {a.clientes?.nome ?? 'Sem cliente'}</h3>
                <span className="s">{a.veiculos?.modelo} {a.veiculos?.placa}<br />Mecânico: {a.mecanicos?.nome ?? 'a definir'}</span></div>
              <span className={'pill ' + COR[a.status]}>{ROT[a.status]}</span>
            </div>
            {a.observacao && <p className="s" style={{ marginTop: 6 }}>{a.observacao}</p>}
            {aberto && (
              <div className="row" style={{ flexWrap: 'wrap', marginTop: 8 }}>
                {a.ordem_id
                  ? <Link className="btn sm" href={'/os/' + a.ordem_id}>Ver OS</Link>
                  : <form action={abrirOS}><input type="hidden" name="id" value={a.id} /><button className="btn sm">Abrir OS</button></form>}
                {a.status === 'agendado' && btn(a.id, 'confirmado', 'Confirmar')}
                {btn(a.id, 'concluido', 'Concluir')}
                {btn(a.id, 'faltou', 'Faltou')}
                {btn(a.id, 'cancelado', 'Cancelar')}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
