import { revalidatePath } from 'next/cache';
import { ctx } from '@/lib/supabase';
import FotoUpload from '@/components/FotoUpload';

async function registrar(fd: FormData) {
  'use server';
  const { s, m } = await ctx();
  const { error } = await s.from('checkin_fotos').insert({ empresa_id: m.empresa_id, ordem_id: fd.get('ordem_id'), tipo: fd.get('tipo'), path: fd.get('path') });
  if (error) throw new Error(error.message);
  revalidatePath('/mecanico');
}

export default async function Mecanico() {
  const { s, m } = await ctx();
  const { data: os } = await s.from('ordens')
    .select('id,numero,status,clientes(nome),veiculos(placa,modelo),checkin_fotos(id)')
    .in('status', ['aberta', 'orcamento', 'em_servico']).order('aberta_em', { ascending: false });
  return (
    <>
      <h2>Check-in dos veículos</h2>
      <p className="s">Fotografe o carro e o painel na entrada. Cada foto guarda data e hora.</p>
      {(os ?? []).length === 0 && <p className="s">Nenhuma OS aberta no momento.</p>}
      {(os ?? []).map((o: any) => (
        <div className="card tag" key={o.id}>
          <div className="row"><div className="sp"><h3>OS {o.numero}: {o.clientes?.nome}</h3><span className="s">{o.veiculos?.modelo} {o.veiculos?.placa}</span></div>
            <span className={'pill ' + ((o.checkin_fotos?.length ?? 0) >= 6 ? 'ok' : 'warn')}>{o.checkin_fotos?.length ?? 0} fotos</span></div>
          <FotoUpload empresaId={m.empresa_id} ordemId={o.id} registrar={registrar} />
        </div>
      ))}
    </>
  );
}
