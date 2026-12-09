-- Apply only to a dedicated test Supabase project after owner approval.
-- No data from existing free learning features is migrated.
begin;
create table public.commerce_checkouts (
  session_id text primary key check (session_id ~ '^cs_test_[A-Za-z0-9_]+$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  sku text not null check (sku in ('pro-monthly','pro-annual','memory-workbook','oop-masterclass','python-projects')),
  price_id text not null check (price_id ~ '^price_[A-Za-z0-9]+$'),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
create index commerce_checkouts_owner on public.commerce_checkouts(user_id);
create table public.commerce_webhook_events (
  event_id text primary key check (event_id ~ '^evt_[A-Za-z0-9_]+$'),
  session_id text not null references public.commerce_checkouts(session_id) on delete cascade,
  received_at timestamptz not null default now()
);
alter table public.commerce_checkouts enable row level security;
alter table public.commerce_webhook_events enable row level security;
revoke all on public.commerce_checkouts, public.commerce_webhook_events from public, anon, authenticated;
grant select on public.commerce_checkouts to authenticated;
grant select,insert,update,delete on public.commerce_checkouts, public.commerce_webhook_events to service_role;
create policy commerce_own_read on public.commerce_checkouts for select to authenticated using (auth.uid() = user_id);
-- No browser write policies or event read policies.

create function public.commerce_register_checkout(p_session text,p_user uuid,p_sku text,p_price text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.commerce_checkouts(session_id,user_id,sku,price_id)
  values(p_session,p_user,p_sku,p_price) on conflict(session_id) do nothing;
  if not exists(select 1 from public.commerce_checkouts where session_id=p_session and user_id=p_user and sku=p_sku and price_id=p_price) then
    raise exception 'Checkout registration mismatch';
  end if;
end $$;

create function public.commerce_find_checkout(p_session text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select to_jsonb(c) from public.commerce_checkouts c where c.session_id=p_session
$$;
create function public.commerce_list_checkouts(p_user uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) from (
    select * from public.commerce_checkouts where user_id=p_user and verified
    order by created_at desc limit 101
  ) c
$$;
create function public.commerce_verify_checkout(p_event text,p_session text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  -- In one transaction: event ID is unique; event and verified state roll back together.
  insert into public.commerce_webhook_events(event_id,session_id) values(p_event,p_session)
    on conflict(event_id) do nothing;
  if not exists(select 1 from public.commerce_webhook_events where event_id=p_event and session_id=p_session) then
    raise exception 'Event registration mismatch';
  end if;
  update public.commerce_checkouts set verified=true where session_id=p_session;
end $$;
revoke all on function public.commerce_register_checkout(text,uuid,text,text),
  public.commerce_find_checkout(text), public.commerce_list_checkouts(uuid),
  public.commerce_verify_checkout(text,text) from public, anon, authenticated;
grant execute on function public.commerce_register_checkout(text,uuid,text,text),
  public.commerce_find_checkout(text), public.commerce_list_checkouts(uuid),
  public.commerce_verify_checkout(text,text) to service_role;
commit;
