-- Módulo 6: IA com limite por licença, calendário sazonal, clima por cidade e relatórios de compras.
alter table empresas add column if not exists cidade text;
alter table empresas add column if not exists lat numeric(9,6);
alter table empresas add column if not exists lon numeric(9,6);

create or replace function protege_licenca() returns trigger language plpgsql set search_path=public as $$
begin
  if auth.uid() is not null and (new.plano is distinct from old.plano or new.limites is distinct from old.limites) then
    raise exception 'plano e limites só podem ser alterados pelo administrador do sistema';
  end if;
  return new;
end $$;
drop trigger if exists trg_protege_licenca on empresas;
create trigger trg_protege_licenca before update on empresas for each row execute function protege_licenca();
revoke execute on function protege_licenca() from public, anon, authenticated;

create table if not exists ia_uso (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  user_id uuid default auth.uid(),
  recurso text not null, modelo text, tokens_in int, tokens_out int,
  criado_em timestamptz not null default now()
);
create index if not exists ia_uso_emp_idx on ia_uso (empresa_id, criado_em desc);
alter table ia_uso enable row level security;
drop policy if exists ia_uso_ver on ia_uso;
create policy ia_uso_ver on ia_uso for select to authenticated
  using (empresa_id in (select minhas_empresas()) and meu_papel(empresa_id) in ('master','admin'));

create table if not exists calendario_sazonal (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  nome text not null, inicio date not null, fim date not null, tema text,
  check (fim >= inicio)
);
alter table calendario_sazonal enable row level security;
drop policy if exists calendario_rw on calendario_sazonal;
create policy calendario_rw on calendario_sazonal for all to authenticated
  using (empresa_id in (select minhas_empresas())) with check (empresa_id in (select minhas_empresas()));

create or replace function ia_consumir(emp uuid, recurso text) returns jsonb language plpgsql security definer set search_path=public as $$
declare lim int; usados int; novo uuid;
begin
  if meu_papel(emp) is null then raise exception 'sem acesso'; end if;
  perform 1 from empresas where id = emp for update;
  select coalesce((limites->>'ia')::int, 0) into lim from empresas where id = emp;
  if lim <= 0 then raise exception 'A IA não está incluída no plano desta oficina.'; end if;
  select count(*) into usados from ia_uso where empresa_id = emp and criado_em >= date_trunc('month', now());
  if usados >= lim then raise exception 'O limite de % usos de IA deste mês foi atingido.', lim; end if;
  insert into ia_uso(empresa_id, user_id, recurso) values (emp, auth.uid(), recurso) returning id into novo;
  return jsonb_build_object('uso', novo, 'limite', lim, 'usados', usados + 1);
end $$;

create or replace function ia_fechar(uso uuid, modelo text, tin int, tout int) returns void language sql security definer set search_path=public as $$
  update ia_uso set modelo = $2, tokens_in = $3, tokens_out = $4 where id = $1 and user_id = auth.uid() $$;

create or replace function ia_estornar(uso uuid) returns void language sql security definer set search_path=public as $$
  delete from ia_uso where id = $1 and user_id = auth.uid() and modelo is null $$;

create or replace function ia_status(emp uuid) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('limite', coalesce((e.limites->>'ia')::int, 0),
    'usados', (select count(*) from ia_uso u where u.empresa_id = e.id and u.criado_em >= date_trunc('month', now())))
  from empresas e where e.id = emp and meu_papel(e.id) is not null $$;

create or replace function compras_sugeridas(emp uuid, dias int default 60)
returns table(peca_id uuid, nome text, codigo text, saldo numeric, estoque_min numeric, consumo numeric, sugerido numeric,
              melhor_custo numeric, melhor_fornecedor text, ultimo_custo numeric)
language sql stable set search_path=public as $$
  with base as (
    select p.id, p.nome, p.codigo, p.estoque_min,
      coalesce((select sum(m.qtd) from movimentos_estoque m where m.peca_id = p.id), 0) as saldo,
      coalesce((select -sum(m.qtd) from movimentos_estoque m where m.peca_id = p.id and m.tipo = 'saida'
                and m.criado_em >= now() - make_interval(days => greatest(dias, 1))), 0) as consumo
    from pecas p where p.empresa_id = emp and not p.giro and p.ativo
  ), alvo as (
    select b.*, greatest(b.estoque_min, ceil(b.consumo * 30.0 / greatest(dias, 1))) as alvo from base b
  )
  select a.id, a.nome, a.codigo, a.saldo, a.estoque_min, a.consumo, greatest(0, a.alvo - a.saldo),
    (select c.custo_unit from notas_entrada_itens c join notas_entrada n on n.id = c.nota_id
      where c.peca_id = a.id and n.status = 'lancada' order by c.custo_unit asc limit 1),
    (select n.fornecedor from notas_entrada_itens c join notas_entrada n on n.id = c.nota_id
      where c.peca_id = a.id and n.status = 'lancada' order by c.custo_unit asc limit 1),
    (select c.custo_unit from notas_entrada_itens c join notas_entrada n on n.id = c.nota_id
      where c.peca_id = a.id and n.status = 'lancada' order by n.emissao desc nulls last, n.criado_em desc limit 1)
  from alvo a
  where a.alvo > a.saldo and (a.saldo <= a.estoque_min or a.consumo > 0)
  order by (a.saldo <= a.estoque_min) desc, a.nome $$;

create or replace function pecas_paradas(emp uuid, dias int default 90)
returns table(peca_id uuid, nome text, saldo numeric, custo_medio numeric, valor_parado numeric, ultima_saida date)
language sql stable set search_path=public as $$
  select p.id, p.nome, s.saldo, p.custo_medio, round(s.saldo * p.custo_medio, 2),
    (select max(m.criado_em)::date from movimentos_estoque m where m.peca_id = p.id and m.tipo = 'saida')
  from pecas p
  join lateral (select coalesce(sum(qtd), 0) as saldo from movimentos_estoque where peca_id = p.id) s on true
  where p.empresa_id = emp and not p.giro and p.ativo and s.saldo > 0
    and not exists (select 1 from movimentos_estoque m where m.peca_id = p.id and m.tipo = 'saida'
                    and m.criado_em >= now() - make_interval(days => greatest(dias, 1)))
  order by 5 desc $$;

revoke execute on function ia_consumir(uuid,text), ia_fechar(uuid,text,int,int), ia_estornar(uuid), ia_status(uuid),
  compras_sugeridas(uuid,int), pecas_paradas(uuid,int) from public, anon;
grant execute on function ia_consumir(uuid,text), ia_fechar(uuid,text,int,int), ia_estornar(uuid), ia_status(uuid),
  compras_sugeridas(uuid,int), pecas_paradas(uuid,int) to authenticated;
