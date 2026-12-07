-- MCP-Zugang für den Immobilien-Kalkulator (Token-geschützt)
alter table public.immo_config add column if not exists mcp_token_hash text;
update public.immo_config set mcp_token_hash = extensions.crypt('<TOKEN>', extensions.gen_salt('bf')) where id = 1;

create or replace function public._immo_token_ok(p_token text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare h text; n int;
begin
  select count(*) into n from immo_fails where ts > now() - interval '15 minutes';
  if n >= 20 then return 'locked'; end if;
  select mcp_token_hash into h from immo_config where id = 1;
  if h is not null and length(coalesce(p_token,'')) >= 20 and extensions.crypt(p_token, h) = h then return 'ok'; end if;
  insert into immo_fails default values;
  return 'token';
end $$;

create or replace function public.immo_mcp_get(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s text; r immo_store;
begin
  s := _immo_token_ok(p_token);
  if s <> 'ok' then return jsonb_build_object('error', s); end if;
  select * into r from immo_store where id = 'main';
  return jsonb_build_object('ok', true, 'data', r.data, 'updated_at', r.updated_at, 'updated_by', r.updated_by);
end $$;

-- Ein Objekt anlegen oder ersetzen (per id), Rest der Daten bleibt unverändert
create or replace function public.immo_mcp_put_property(p_token text, p_prop jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s text; r immo_store; d jsonb; props jsonb; idx int; t timestamptz := clock_timestamp();
begin
  s := _immo_token_ok(p_token);
  if s <> 'ok' then return jsonb_build_object('error', s); end if;
  if p_prop is null or coalesce(p_prop->>'id','') = '' or jsonb_typeof(p_prop->'inputs') <> 'object' then return jsonb_build_object('error','format'); end if;
  select * into r from immo_store where id = 'main' for update;
  d := coalesce(r.data, jsonb_build_object('v',2,'properties','[]'::jsonb,'deleted','[]'::jsonb));
  props := coalesce(d->'properties','[]'::jsonb);
  select (i - 1) into idx from jsonb_array_elements(props) with ordinality as e(p, i) where e.p->>'id' = p_prop->>'id';
  if idx is null then props := props || jsonb_build_array(p_prop);
  else props := jsonb_set(props, array[idx::text], p_prop); end if;
  d := jsonb_set(d, '{properties}', props);
  if r.data is not null then insert into immo_history(data, saved_by) values (r.data, r.updated_by); end if;
  delete from immo_history where id not in (select id from immo_history order by id desc limit 100);
  insert into immo_store(id, data, updated_at, updated_by) values ('main', d, t, 'Claude')
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'updated_at', t, 'created', idx is null);
end $$;

revoke all on function public._immo_token_ok(text) from public, anon, authenticated;
revoke all on function public.immo_mcp_get(text) from public;
revoke all on function public.immo_mcp_put_property(text, jsonb) from public;
grant execute on function public.immo_mcp_get(text) to anon;
grant execute on function public.immo_mcp_put_property(text, jsonb) to anon;
