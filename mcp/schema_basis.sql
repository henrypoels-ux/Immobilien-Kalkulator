-- Immobilien-Kalkulator: Datenspeicher mit PIN (serverseitig geprüft)
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.immo_config (id int primary key default 1 check (id = 1), pin_hash text not null);
create table if not exists public.immo_store  (id text primary key, data jsonb not null, updated_at timestamptz not null default now(), updated_by text);
create table if not exists public.immo_history(id bigserial primary key, data jsonb not null, saved_at timestamptz not null default now(), saved_by text);
create table if not exists public.immo_fails  (id bigserial primary key, ts timestamptz not null default now());

alter table public.immo_config  enable row level security;
alter table public.immo_store   enable row level security;
alter table public.immo_history enable row level security;
alter table public.immo_fails   enable row level security;
revoke all on public.immo_config, public.immo_store, public.immo_history, public.immo_fails from anon, authenticated;

insert into public.immo_config(id, pin_hash) values (1, extensions.crypt('<PIN>', extensions.gen_salt('bf')))
on conflict (id) do update set pin_hash = excluded.pin_hash;

-- PIN prüfen, mit Sperre nach 20 Fehlversuchen in 15 Minuten
create or replace function public._immo_pin_ok(p_pin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare h text; n int;
begin
  select count(*) into n from immo_fails where ts > now() - interval '15 minutes';
  if n >= 20 then return 'locked'; end if;
  select pin_hash into h from immo_config where id = 1;
  if h is not null and extensions.crypt(coalesce(p_pin,''), h) = h then return 'ok'; end if;
  insert into immo_fails default values;
  delete from immo_fails where ts < now() - interval '1 day';
  return 'pin';
end $$;

create or replace function public.immo_load(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s text; r immo_store;
begin
  s := _immo_pin_ok(p_pin);
  if s <> 'ok' then return jsonb_build_object('error', s); end if;
  select * into r from immo_store where id = 'main';
  return jsonb_build_object('ok', true, 'data', r.data, 'updated_at', r.updated_at, 'updated_by', r.updated_by);
end $$;

-- Speichern mit Konfliktschutz: p_base = updated_at, auf dem der Client aufbaut
create or replace function public.immo_save(p_pin text, p_data jsonb, p_base timestamptz, p_who text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s text; r immo_store; t timestamptz := clock_timestamp();
begin
  s := _immo_pin_ok(p_pin);
  if s <> 'ok' then return jsonb_build_object('error', s); end if;
  if p_data is null or jsonb_typeof(p_data->'properties') <> 'array' then return jsonb_build_object('error','format'); end if;
  select * into r from immo_store where id = 'main' for update;
  if found and p_base is distinct from r.updated_at then
    return jsonb_build_object('error','conflict','data', r.data, 'updated_at', r.updated_at, 'updated_by', r.updated_by);
  end if;
  if found then insert into immo_history(data, saved_by) values (r.data, r.updated_by); end if;
  delete from immo_history where id not in (select id from immo_history order by id desc limit 100);
  insert into immo_store(id, data, updated_at, updated_by) values ('main', p_data, t, left(p_who, 40))
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'updated_at', t);
end $$;

revoke all on function public._immo_pin_ok(text) from public, anon, authenticated;
revoke all on function public.immo_load(text) from public;
revoke all on function public.immo_save(text, jsonb, timestamptz, text) from public;
grant execute on function public.immo_load(text) to anon;
grant execute on function public.immo_save(text, jsonb, timestamptz, text) to anon;
