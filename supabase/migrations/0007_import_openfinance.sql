-- Importação legada + Open Finance (pedido/status). Docs PY/AR já em clientes.doc_tipo (0001).

create table if not exists importacoes_legado (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  arquivo_nome text,
  status text not null default 'processando'
    check (status in ('processando','concluida','parcial','erro')),
  resumo jsonb not null default '{}',
  avisos jsonb not null default '[]',
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);

create index if not exists importacoes_legado_emp_idx
  on importacoes_legado (empresa_id, criado_em desc);

create table if not exists open_finance_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  instituicao text not null,
  instituicao_codigo text,
  status text not null default 'solicitado'
    check (status in ('solicitado','em_analise','aguardando_cliente','integrado','recusado','cancelado')),
  obs text,
  contato_email text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);

create index if not exists open_finance_emp_idx
  on open_finance_solicitacoes (empresa_id, criado_em desc);

alter table importacoes_legado enable row level security;
alter table open_finance_solicitacoes enable row level security;

drop policy if exists importacoes_legado_rw on importacoes_legado;
create policy importacoes_legado_rw on importacoes_legado
  for all to authenticated
  using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

drop policy if exists open_finance_solicitacoes_rw on open_finance_solicitacoes;
create policy open_finance_solicitacoes_rw on open_finance_solicitacoes
  for all to authenticated
  using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

-- Amplia doc_tipo se constraint antiga existir (idempotente via drop/add).
do $$
begin
  alter table clientes drop constraint if exists clientes_doc_tipo_check;
  alter table clientes add constraint clientes_doc_tipo_check
    check (doc_tipo in ('cpf','cnpj','dni_ar','ci_py','ruc_py','cuit_ar','outro'));
exception when others then
  null;
end $$;
