-- Módulo 3: estoque, peças de giro e entrada por nota (XML).
alter table empresas
  add column regime text not null default 'simples' check (regime in ('simples','presumido','real')),
  add column uf text,
  add column credita_icms boolean not null default false,
  add column credita_pis_cofins boolean not null default false;

create table pecas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  codigo text, nome text not null, categoria text, unidade text not null default 'un',
  estoque_min numeric(12,3) not null default 0,
  custo_medio numeric(12,4) not null default 0,
  preco_venda numeric(12,2) not null default 0,
  giro boolean not null default false, ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa_id, codigo)
);
alter table ordem_itens
  add column tipo text not null default 'servico' check (tipo in ('servico','peca')),
  add column peca_id uuid references pecas,
  add column qtd numeric(12,3) not null default 1;

create table notas_entrada (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  fornecedor text, fornecedor_cnpj text, numero text, serie text, chave text, emissao date,
  total numeric(12,2) not null default 0,
  icms numeric(12,2) not null default 0, ipi numeric(12,2) not null default 0, st numeric(12,2) not null default 0,
  pis numeric(12,2) not null default 0, cofins numeric(12,2) not null default 0, frete numeric(12,2) not null default 0,
  duplicatas jsonb not null default '[]',
  status text not null default 'conferir' check (status in ('conferir','lancada','cancelada')),
  criado_em timestamptz not null default now(),
  unique (empresa_id, chave)
);
create table notas_entrada_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  nota_id uuid not null references notas_entrada on delete cascade,
  peca_id uuid references pecas,
  codigo text, descricao text not null, ncm text, cfop text,
  qtd numeric(12,3) not null check (qtd > 0),
  vl_unit numeric(12,4) not null, vl_total numeric(12,2) not null,
  icms numeric(12,2) not null default 0, ipi numeric(12,2) not null default 0, st numeric(12,2) not null default 0,
  pis numeric(12,2) not null default 0, cofins numeric(12,2) not null default 0,
  frete numeric(12,2) not null default 0, desconto numeric(12,2) not null default 0,
  custo_unit numeric(12,4)
);
create table movimentos_estoque (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  peca_id uuid not null references pecas on delete cascade,
  tipo text not null check (tipo in ('entrada','saida','ajuste','giro')),
  qtd numeric(12,3) not null,
  custo_unit numeric(12,4),
  ordem_id uuid references ordens, nota_id uuid references notas_entrada,
  obs text, criado_em timestamptz not null default now(), criado_por uuid default auth.uid()
);
create index on movimentos_estoque (peca_id);
create index on notas_entrada_itens (nota_id);

create view v_saldo_pecas with (security_invoker = true) as
  select p.*, coalesce(sum(m.qtd), 0) as saldo
  from pecas p left join movimentos_estoque m on m.peca_id = p.id
  group by p.id;

do $$ declare t text; begin
  foreach t in array array['pecas','notas_entrada','notas_entrada_itens','movimentos_estoque'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated using (empresa_id in (select minhas_empresas())) with check (empresa_id in (select minhas_empresas()))', t||'_rw', t);
  end loop;
end $$;
create trigger aud_notas after insert or update or delete on notas_entrada for each row execute function log_alteracao();
create trigger aud_pecas after insert or update or delete on pecas for each row execute function log_alteracao();

-- Peça removida da OS volta para o estoque.
create function estorna_peca() returns trigger language plpgsql set search_path=public as $$
begin
  if old.tipo = 'peca' and old.peca_id is not null then
    insert into movimentos_estoque(empresa_id, peca_id, tipo, qtd, ordem_id, obs)
    values (old.empresa_id, old.peca_id, 'ajuste', old.qtd, old.ordem_id, 'Estorno: peça removida da OS');
  end if;
  return old;
end $$;
create trigger trg_estorna_peca before delete on ordem_itens for each row execute function estorna_peca();

-- Usa uma peça do estoque na OS (baixa o saldo e lança o item).
create function usar_peca(ordem uuid, peca uuid, q numeric) returns void language plpgsql set search_path=public as $$
declare o ordens%rowtype; p pecas%rowtype; saldo numeric;
begin
  select * into o from ordens where id = ordem;
  if not found then raise exception 'OS não encontrada'; end if;
  select * into p from pecas where id = peca and empresa_id = o.empresa_id for update;
  if not found then raise exception 'peça não encontrada'; end if;
  if q is null or q <= 0 then raise exception 'quantidade inválida'; end if;
  select coalesce(sum(qtd), 0) into saldo from movimentos_estoque where peca_id = peca;
  if saldo < q then raise exception 'estoque insuficiente (saldo %)', saldo; end if;
  insert into movimentos_estoque(empresa_id, peca_id, tipo, qtd, custo_unit, ordem_id, obs)
    values (o.empresa_id, peca, 'saida', -q, p.custo_medio, ordem, 'OS ' || o.numero);
  insert into ordem_itens(empresa_id, ordem_id, descricao, preco, tipo, peca_id, qtd, comissao_pct)
    values (o.empresa_id, ordem, p.nome, round(q * p.preco_venda, 2), 'peca', peca, q, 0);
end $$;

-- Peça de giro: comprada só para esta OS (entra e sai no mesmo ato, sem criar saldo).
create function peca_giro_na_os(ordem uuid, descricao text, q numeric, custo numeric, preco numeric, forn text default null)
returns void language plpgsql set search_path=public as $$
declare o ordens%rowtype; pid uuid;
begin
  select * into o from ordens where id = ordem;
  if not found then raise exception 'OS não encontrada'; end if;
  if q is null or q <= 0 then raise exception 'quantidade inválida'; end if;
  insert into pecas(empresa_id, nome, giro, custo_medio, preco_venda)
    values (o.empresa_id, descricao, true, coalesce(custo, 0), round(preco / q, 2)) returning id into pid;
  insert into movimentos_estoque(empresa_id, peca_id, tipo, qtd, custo_unit, ordem_id, obs)
    values (o.empresa_id, pid, 'giro', q, custo, ordem, 'Compra para a OS ' || o.numero || coalesce(' (' || forn || ')', ''));
  insert into movimentos_estoque(empresa_id, peca_id, tipo, qtd, custo_unit, ordem_id, obs)
    values (o.empresa_id, pid, 'saida', -q, custo, ordem, 'OS ' || o.numero);
  insert into ordem_itens(empresa_id, ordem_id, descricao, preco, tipo, peca_id, qtd, comissao_pct)
    values (o.empresa_id, ordem, descricao, preco, 'peca', pid, q, 0);
end $$;

-- Entrada manual (sem nota): atualiza o custo médio.
create function entrada_manual(peca uuid, q numeric, custo numeric, obs text default null) returns void language plpgsql set search_path=public as $$
declare p pecas%rowtype; saldo numeric;
begin
  select * into p from pecas where id = peca for update;
  if not found then raise exception 'peça não encontrada'; end if;
  if q is null or q = 0 then raise exception 'quantidade inválida'; end if;
  select coalesce(sum(qtd), 0) into saldo from movimentos_estoque where peca_id = peca;
  if q > 0 and custo is not null then
    update pecas set custo_medio = case when saldo <= 0 then custo else (saldo * p.custo_medio + q * custo) / (saldo + q) end where id = peca;
  end if;
  insert into movimentos_estoque(empresa_id, peca_id, tipo, qtd, custo_unit, obs)
    values (p.empresa_id, peca, case when q > 0 then 'entrada' else 'ajuste' end, q, custo, obs);
end $$;

-- Lança a nota: cria as peças novas, dá entrada no estoque e calcula o custo médio.
create function confirmar_nota(nota uuid) returns void language plpgsql set search_path=public as $$
declare n notas_entrada%rowtype; e empresas%rowtype; it record; pid uuid; custo numeric; saldo numeric; pm pecas%rowtype;
begin
  select * into n from notas_entrada where id = nota;
  if not found then raise exception 'nota não encontrada'; end if;
  if meu_papel(n.empresa_id) is null or meu_papel(n.empresa_id) not in ('master','admin','financeiro') then raise exception 'sem permissão'; end if;
  if n.status <> 'conferir' then raise exception 'nota já lançada ou cancelada'; end if;
  select * into e from empresas where id = n.empresa_id;
  for it in select * from notas_entrada_itens where nota_id = nota loop
    pid := it.peca_id;
    if pid is null and it.codigo is not null then
      select id into pid from pecas where empresa_id = n.empresa_id and codigo = it.codigo;
    end if;
    if pid is null then
      insert into pecas(empresa_id, codigo, nome) values (n.empresa_id, it.codigo, it.descricao) returning id into pid;
    end if;
    custo := (it.vl_total + it.ipi + it.st + it.frete - it.desconto
              - case when e.credita_icms then it.icms else 0 end
              - case when e.credita_pis_cofins then it.pis + it.cofins else 0 end) / it.qtd;
    select coalesce(sum(qtd), 0) into saldo from movimentos_estoque where peca_id = pid;
    select * into pm from pecas where id = pid for update;
    update pecas set custo_medio = case when saldo <= 0 then custo else (saldo * pm.custo_medio + it.qtd * custo) / (saldo + it.qtd) end where id = pid;
    insert into movimentos_estoque(empresa_id, peca_id, tipo, qtd, custo_unit, nota_id, obs)
      values (n.empresa_id, pid, 'entrada', it.qtd, custo, nota, 'NF ' || coalesce(n.numero, ''));
    update notas_entrada_itens set peca_id = pid, custo_unit = custo where id = it.id;
  end loop;
  update notas_entrada set status = 'lancada' where id = nota;
end $$;

-- Comissão passa a contar só serviços (peça não gera comissão).
create or replace function comissoes_periodo(emp uuid, ini date, fim date)
returns table(mecanico_id uuid, nome text, fixo numeric, comissao numeric)
language sql stable security definer set search_path=public as $$
  select m.id, m.nome, m.fixo,
    coalesce(sum(i.preco * i.comissao_pct / 100) filter (where i.tipo = 'servico' and o.paga_em::date between ini and fim), 0)
  from mecanicos m
  left join ordem_itens i on i.mecanico_id = m.id
  left join ordens o on o.id = i.ordem_id
  where m.empresa_id = emp and meu_papel(emp) in ('master','admin','financeiro')
  group by m.id $$;

revoke execute on function estorna_peca() from public, anon, authenticated;
revoke execute on function usar_peca(uuid,uuid,numeric), peca_giro_na_os(uuid,text,numeric,numeric,numeric,text),
  entrada_manual(uuid,numeric,numeric,text), confirmar_nota(uuid) from public, anon;
grant execute on function usar_peca(uuid,uuid,numeric), peca_giro_na_os(uuid,text,numeric,numeric,numeric,text),
  entrada_manual(uuid,numeric,numeric,text), confirmar_nota(uuid) to authenticated;
