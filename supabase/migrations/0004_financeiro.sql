-- Módulo 4: contas a pagar, gastos internos, alertas e pacote para a contabilidade.
alter table empresas add column alerta_dias int not null default 3 check (alerta_dias between 0 and 60);

create table contas_pagar (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  fornecedor text, descricao text not null,
  categoria text not null default 'geral',
  origem text not null default 'manual' check (origem in ('manual','nota','interno')),
  valor numeric(12,2) not null check (valor > 0),
  vencimento date not null, pago_em date,
  nota_id uuid references notas_entrada on delete set null,
  criado_em timestamptz not null default now(), criado_por uuid default auth.uid()
);
create index on contas_pagar (empresa_id, vencimento) where pago_em is null;
create table pacotes_contabilidade (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas on delete cascade,
  ini date not null, fim date not null check (fim >= ini),
  status text not null default 'rascunho' check (status in ('rascunho','liberado')),
  liberado_por uuid, liberado_em timestamptz,
  criado_em timestamptz not null default now()
);

alter table contas_pagar enable row level security;
alter table pacotes_contabilidade enable row level security;
create policy contas_fin on contas_pagar for all to authenticated
  using (empresa_id in (select minhas_empresas()) and meu_papel(empresa_id) in ('master','admin','financeiro'))
  with check (empresa_id in (select minhas_empresas()) and meu_papel(empresa_id) in ('master','admin','financeiro'));
create policy pacotes_fin on pacotes_contabilidade for all to authenticated
  using (empresa_id in (select minhas_empresas()) and meu_papel(empresa_id) in ('master','admin','financeiro'))
  with check (empresa_id in (select minhas_empresas()) and meu_papel(empresa_id) in ('master','admin','financeiro'));
create trigger aud_contas after insert or update or delete on contas_pagar for each row execute function log_alteracao();
create trigger aud_pacotes after insert or update or delete on pacotes_contabilidade for each row execute function log_alteracao();

-- Nota lançada gera as contas a pagar a partir das duplicatas do XML.
create function nota_gera_contas() returns trigger language plpgsql set search_path=public as $$
declare d jsonb;
begin
  if new.status = 'lancada' and old.status = 'conferir' then
    for d in select * from jsonb_array_elements(new.duplicatas) loop
      insert into contas_pagar(empresa_id, fornecedor, descricao, categoria, origem, valor, vencimento, nota_id)
      values (new.empresa_id, new.fornecedor, 'NF ' || coalesce(new.numero, '') || ' parcela ' || coalesce(d->>'numero', ''),
              'compra de peças', 'nota', (d->>'valor')::numeric, (d->>'vencimento')::date, new.id);
    end loop;
  end if;
  return new;
end $$;
create trigger trg_nota_gera_contas after update of status on notas_entrada for each row execute function nota_gera_contas();

create function pagar_conta(conta uuid, data date default current_date) returns void language plpgsql set search_path=public as $$
declare e uuid;
begin
  select empresa_id into e from contas_pagar where id = conta;
  if not found then raise exception 'conta não encontrada'; end if;
  if meu_papel(e) is null or meu_papel(e) not in ('master','admin','financeiro') then raise exception 'sem permissão'; end if;
  update contas_pagar set pago_em = data where id = conta;
end $$;

-- Só o financeiro (ou master/admin) libera o pacote para a contabilidade.
create function liberar_pacote(pacote uuid) returns void language plpgsql set search_path=public as $$
declare e uuid;
begin
  select empresa_id into e from pacotes_contabilidade where id = pacote;
  if not found then raise exception 'pacote não encontrado'; end if;
  if meu_papel(e) is null or meu_papel(e) not in ('master','admin','financeiro') then raise exception 'sem permissão'; end if;
  update pacotes_contabilidade set status = 'liberado', liberado_por = auth.uid(), liberado_em = now() where id = pacote;
end $$;

revoke execute on function nota_gera_contas() from public, anon, authenticated;
revoke execute on function pagar_conta(uuid,date), liberar_pacote(uuid) from public, anon;
grant execute on function pagar_conta(uuid,date), liberar_pacote(uuid) to authenticated;
