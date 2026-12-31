-- Online storage for Siddiquia Amal Tracker (Supabase project ketzuhfolwhofrnliirf).
-- Each device keeps its own count per amal and day; totals are the sum over
-- devices, so two phones counting at once never overwrite each other and a
-- repeated upload never counts twice. The tables are reachable only through
-- amal_sync(), which works on the signed-in user's rows.
create sequence public.amal_rev;

create table public.amal_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 64),
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and length(doc::text) <= 6000),
  deleted boolean not null default false,
  edited_at timestamptz not null default now(),
  seq bigint not null default nextval('public.amal_rev'),
  rev bigint not null default nextval('public.amal_rev'),
  primary key (user_id, id)
);

-- day 1900-01-01 holds the count from before daily records existed.
create table public.amal_logs (
  user_id uuid not null,
  amal_id text not null,
  day date not null,
  device_id text not null check (length(device_id) between 1 and 64),
  count bigint not null check (count between -1000000000000 and 1000000000000),
  rev bigint not null default nextval('public.amal_rev'),
  primary key (user_id, amal_id, day, device_id),
  foreign key (user_id, amal_id) references public.amal_items(user_id, id) on delete cascade
);

alter table public.amal_items enable row level security;
alter table public.amal_logs enable row level security;
revoke all on public.amal_items, public.amal_logs from public, anon, authenticated;
revoke all on sequence public.amal_rev from public, anon, authenticated;

-- Saves this device's changes, then returns the account's amals and the other
-- devices' counts; only {"seen"} when nothing changed since p_seen.
create function public.amal_sync(p_device text, p_items jsonb, p_logs jsonb, p_seen text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_seen text;
begin
  if v_uid is null then raise exception 'AMAL_LOGIN_REQUIRED' using errcode = '42501'; end if;
  if jsonb_array_length(p_items) > 1000 or jsonb_array_length(p_logs) > 5000 then
    raise exception 'AMAL_TOO_MANY_ROWS';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('amal:' || v_uid::text, 0));

  insert into public.amal_items as i (user_id, id, doc, deleted, edited_at)
  select v_uid, x.id, coalesce(x.doc, '{}'::jsonb), coalesce(x.deleted, false), least(coalesce(x.edited_at, now()), now())
  from (
    select distinct on (e->>'id') e->>'id' as id, e->'doc' as doc, (e->>'deleted')::boolean as deleted,
           (e->>'edited_at')::timestamptz as edited_at, n
    from jsonb_array_elements(p_items) with ordinality t(e, n)
    order by e->>'id', n desc
  ) x order by x.n
  on conflict (user_id, id) do update
    set doc = case when excluded.deleted then i.doc else excluded.doc end,
        deleted = excluded.deleted, edited_at = excluded.edited_at, rev = nextval('public.amal_rev')
    -- A deletion is final: the app gives a restored amal a new id.
    where not i.deleted and (excluded.deleted or excluded.edited_at >= i.edited_at)
      and (excluded.deleted or excluded.doc is distinct from i.doc);

  delete from public.amal_logs l using public.amal_items i
  where i.user_id = v_uid and i.deleted and l.user_id = v_uid and l.amal_id = i.id;

  insert into public.amal_logs as l (user_id, amal_id, day, device_id, count)
  select v_uid, x.id, x.day, p_device, x.count
  from (
    select distinct on (e->>0, (e->>1)::date) e->>0 as id, (e->>1)::date as day, (e->>2)::bigint as count
    from jsonb_array_elements(p_logs) with ordinality t(e, n)
    order by e->>0, (e->>1)::date, n desc
  ) x
  join public.amal_items i on i.user_id = v_uid and i.id = x.id and not i.deleted
  on conflict (user_id, amal_id, day, device_id) do update
    set count = excluded.count, rev = nextval('public.amal_rev')
    where l.count is distinct from excluded.count;

  if (select count(*) from public.amal_items where user_id = v_uid) > 2000
     or (select count(*) from public.amal_logs where user_id = v_uid) > 200000 then
    raise exception 'AMAL_QUOTA';
  end if;

  select concat_ws(':', (select count(*) || ':' || coalesce(sum(rev), 0) from public.amal_items where user_id = v_uid),
                        (select count(*) || ':' || coalesce(sum(rev), 0) from public.amal_logs where user_id = v_uid and device_id <> p_device))
    into v_seen;
  if v_seen = p_seen then return jsonb_build_object('seen', v_seen); end if;

  return jsonb_build_object('seen', v_seen,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'doc', doc, 'deleted', deleted) order by seq), '[]'::jsonb)
              from public.amal_items where user_id = v_uid),
    'logs', (select coalesce(jsonb_agg(jsonb_build_array(amal_id, day, n)), '[]'::jsonb)
             from (select amal_id, day, sum(count) as n from public.amal_logs
                   where user_id = v_uid and device_id <> p_device group by 1, 2) g));
end $$;

revoke all on function public.amal_sync(text, jsonb, jsonb, text) from public, anon;
grant execute on function public.amal_sync(text, jsonb, jsonb, text) to authenticated;
