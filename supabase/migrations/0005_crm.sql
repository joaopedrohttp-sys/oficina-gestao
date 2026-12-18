-- Módulo 5: CRM, lembretes de manutenção (data x km) e reativação.
alter table empresas add column km_dia_padrao int not null default 40 check (km_dia_padrao >= 0),
                     add column reativar_dias int not null default 180 check (reativar_dias > 0);
alter table veiculos add column km_data date;

create table leads (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  nome text not null, telefone text, origem text,
  status text not null default 'novo' check (status in ('novo','contato','orcamento','ganho','perdido')),
  proxima_acao date, obs text,
  criado_em timestamptz not null default now(), criado_por uuid default auth.uid()
);
create table regras_lembrete (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  nome text not null, servico_id uuid references servicos on delete cascade,
  meses int check (meses > 0), km int check (km > 0), ativo boolean not null default true,
  check (meses is not null or km is not null)
);
create table contatos_log (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  cliente_id uuid references clientes on delete cascade, lead_id uuid references leads on delete cascade,
  canal text not null default 'whatsapp', motivo text, texto text,
  criado_em timestamptz not null default now(), criado_por uuid default auth.uid()
);
do $$ declare t text; begin
  foreach t in array array['leads','regras_lembrete','contatos_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated using (empresa_id in (select minhas_empresas())) with check (empresa_id in (select minhas_empresas()))', t||'_rw', t);
  end loop;
end $$;
create index on contatos_log (empresa_id, criado_em desc);

-- Veículos com manutenção vencida ou próxima, pela data e/ou pelo km (estimado pelo uso médio).
create function lembretes_manutencao(emp uuid, aviso int default 30)
returns table(cliente_id uuid, cliente text, telefone text, aceita boolean, veiculo_id uuid, placa text, modelo text,
              regra text, ultima date, vence_em date, km_estimado int, km_limite int, situacao text)
language sql stable set search_path=public as $$
  with ult as (
    select v.id vid, v.cliente_id, v.placa, v.modelo, v.km km_atual, v.km_data, r.nome regra, r.meses, r.km regra_km,
           max(o.paga_em)::date ultima, (array_agg(o.km_entrada order by o.paga_em desc))[1] km_ult
    from veiculos v
    join regras_lembrete r on r.empresa_id = v.empresa_id and r.ativo
    join ordem_itens i on i.servico_id = r.servico_id
    join ordens o on o.id = i.ordem_id and o.veiculo_id = v.id and o.paga_em is not null
    where v.empresa_id = emp
    group by v.id, r.id
  ), calc as (
    select u.*, c.nome cnome, c.telefone, c.aceita_marketing,
      case when u.meses is not null then (u.ultima + make_interval(months => u.meses))::date end as vence,
      case when u.regra_km is not null and u.km_ult is not null then u.km_ult + u.regra_km end as limite,
      coalesce(u.km_atual, u.km_ult) + greatest(0, current_date - coalesce(u.km_data, u.ultima)) * e.km_dia_padrao as km_est,
      e.km_dia_padrao
    from ult u join clientes c on c.id = u.cliente_id join empresas e on e.id = emp
  )
  select cliente_id, cnome, telefone, aceita_marketing, vid, placa, modelo, regra, ultima, vence, km_est::int, limite,
    case when (vence is not null and vence <= current_date) or (limite is not null and km_est >= limite) then 'vencido' else 'proximo' end
  from calc
  where (vence is not null and vence <= current_date + aviso)
     or (limite is not null and km_est >= limite - aviso * km_dia_padrao)
  order by 1 $$;

-- Clientes que não voltam há muito tempo (só com autorização para contato).
create function clientes_inativos(emp uuid, dias int default 180)
returns table(cliente_id uuid, nome text, telefone text, ultima_visita date, modelo text, placa text)
language sql stable set search_path=public as $$
  select c.id, c.nome, c.telefone, max(o.aberta_em)::date,
         (array_agg(v.modelo order by o.aberta_em desc))[1], (array_agg(v.placa order by o.aberta_em desc))[1]
  from clientes c
  join ordens o on o.cliente_id = c.id
  left join veiculos v on v.id = o.veiculo_id
  where c.empresa_id = emp and c.aceita_marketing
  group by c.id
  having max(o.aberta_em) < now() - make_interval(days => dias)
  order by max(o.aberta_em) $$;

-- Novas oficinas já recebem regras padrão ligadas aos serviços de exemplo.
create or replace function criar_empresa(nome text) returns uuid language plpgsql security definer set search_path=public as $$
declare e uuid; s uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  insert into empresas(nome) values (nome) returning id into e;
  insert into membros(user_id, empresa_id, papel) values (auth.uid(), e, 'master');
  insert into servicos(empresa_id,categoria,nome,preco) values
    (e,'Revisão','Troca de óleo e filtro',260),(e,'Revisão','Checklist de revisão',220),
    (e,'Freios','Pastilhas dianteiras',300),(e,'Freios','Fluido de freio',110),
    (e,'Suspensão','Alinhamento 3D',120),(e,'Elétrica','Diagnóstico com scanner',130);
  select sv.id into s from servicos sv where sv.empresa_id = e and sv.nome = 'Troca de óleo e filtro';
  insert into regras_lembrete(empresa_id, nome, servico_id, meses, km) values (e, 'Troca de óleo', s, 6, 10000);
  select sv.id into s from servicos sv where sv.empresa_id = e and sv.nome = 'Checklist de revisão';
  insert into regras_lembrete(empresa_id, nome, servico_id, meses, km) values (e, 'Revisão geral', s, 12, 20000);
  select sv.id into s from servicos sv where sv.empresa_id = e and sv.nome = 'Fluido de freio';
  insert into regras_lembrete(empresa_id, nome, servico_id, meses) values (e, 'Fluido de freio', s, 24);
  return e;
end $$;

revoke execute on function lembretes_manutencao(uuid,int), clientes_inativos(uuid,int) from public, anon;
grant execute on function lembretes_manutencao(uuid,int), clientes_inativos(uuid,int) to authenticated;
revoke execute on function criar_empresa(text) from public, anon;
grant execute on function criar_empresa(text) to authenticated;
