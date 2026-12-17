-- Módulo 2: agendamento sem conflito de horário por mecânico.
create extension if not exists btree_gist with schema extensions;

alter table agenda
  add column titulo text,
  add column observacao text,
  add column status text not null default 'agendado' check (status in ('agendado','confirmado','concluido','cancelado','faltou')),
  add column criado_por uuid default auth.uid();
update agenda set fim = inicio + interval '1 hour' where fim is null;
alter table agenda alter column fim set not null;
alter table agenda add constraint agenda_fim_ok check (fim > inicio);
-- Um mecânico não pode ter dois agendamentos ativos no mesmo horário.
alter table agenda add constraint agenda_sem_conflito
  exclude using gist (mecanico_id with =, tstzrange(inicio, fim) with &&)
  where (mecanico_id is not null and status in ('agendado','confirmado'));

create function agenda_defaults() returns trigger language plpgsql set search_path=public as $$
begin
  if new.fim is null then new.fim := new.inicio + interval '1 hour'; end if;
  return new;
end $$;
create trigger trg_agenda_defaults before insert or update of inicio, fim on agenda for each row execute function agenda_defaults();
create trigger aud_agenda after insert or update or delete on agenda for each row execute function log_alteracao();
revoke execute on function agenda_defaults() from public, anon, authenticated;

-- Abre a OS a partir de um agendamento (já vinculada ao cliente e ao veículo)
create function abrir_os_da_agenda(ag uuid) returns uuid language plpgsql set search_path=public as $$
declare a agenda%rowtype; o uuid;
begin
  select * into a from agenda where id = ag;
  if not found then raise exception 'agendamento não encontrado'; end if;
  if a.ordem_id is not null then return a.ordem_id; end if;
  if a.cliente_id is null then raise exception 'agendamento sem cliente'; end if;
  insert into ordens(empresa_id, cliente_id, veiculo_id) values (a.empresa_id, a.cliente_id, a.veiculo_id) returning id into o;
  update agenda set ordem_id = o, status = 'confirmado' where id = ag;
  return o;
end $$;
revoke execute on function abrir_os_da_agenda(uuid) from public, anon;
grant execute on function abrir_os_da_agenda(uuid) to authenticated;
