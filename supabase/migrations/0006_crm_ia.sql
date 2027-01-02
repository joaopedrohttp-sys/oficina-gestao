-- CRM IA fase 1: base de conhecimento por empresa + log de eventos da IA.
-- Embeddings / LLM externo entram depois; o contexto operacional já é montado no app.

create table if not exists empresa_conhecimento (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  tipo text not null default 'fato'
    check (tipo in ('fato','processo','preferencia','resumo','outro')),
  titulo text,
  conteudo text not null,
  fonte text default 'manual',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now()
);

create index if not exists empresa_conhecimento_emp_idx
  on empresa_conhecimento (empresa_id, ativo, criado_em desc);

create table if not exists ia_eventos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  user_id uuid default auth.uid(),
  tipo text not null default 'consulta'
    check (tipo in ('consulta','sugestao','indexacao','erro')),
  pergunta text,
  resposta text,
  meta jsonb not null default '{}',
  criado_em timestamptz not null default now()
);

create index if not exists ia_eventos_emp_idx
  on ia_eventos (empresa_id, criado_em desc);

alter table empresa_conhecimento enable row level security;
alter table ia_eventos enable row level security;

drop policy if exists empresa_conhecimento_rw on empresa_conhecimento;
create policy empresa_conhecimento_rw on empresa_conhecimento
  for all to authenticated
  using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

drop policy if exists ia_eventos_rw on ia_eventos;
create policy ia_eventos_rw on ia_eventos
  for all to authenticated
  using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

-- Snapshot operacional para o assistente (sem LLM ainda).
create or replace function crm_contexto_empresa(emp uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  out jsonb;
begin
  if meu_papel(emp) is null then
    raise exception 'sem permissão';
  end if;

  select jsonb_build_object(
    'leads_abertos', (
      select count(*) from leads
      where empresa_id = emp and status in ('novo','contato','orcamento')
    ),
    'leads_por_status', (
      select coalesce(jsonb_object_agg(status, cnt), '{}'::jsonb)
      from (
        select status, count(*)::int cnt from leads
        where empresa_id = emp group by status
      ) t
    ),
    'clientes_total', (
      select count(*) from clientes where empresa_id = emp
    ),
    'os_abertas', (
      select count(*) from ordens
      where empresa_id = emp and status in ('aberta','orcamento','em_servico')
    ),
    'os_prontas', (
      select count(*) from ordens
      where empresa_id = emp and status = 'pronta'
    ),
    'fatos_ativos', (
      select count(*) from empresa_conhecimento
      where empresa_id = emp and ativo
    )
  ) into out;

  return out;
end;
$$;

revoke execute on function crm_contexto_empresa(uuid) from public, anon;
grant execute on function crm_contexto_empresa(uuid) to authenticated;
