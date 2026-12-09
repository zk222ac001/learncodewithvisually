-- Disposable plain PostgreSQL test.
set role service_role;
select public.commerce_register_checkout('cs_test_one','11111111-1111-4111-8111-111111111111','memory-workbook','price_ONE');
select public.commerce_register_checkout('cs_test_two','22222222-2222-4222-8222-222222222222','pro-monthly','price_TWO');
select public.commerce_register_checkout('cs_test_one','11111111-1111-4111-8111-111111111111','memory-workbook','price_ONE');
select public.commerce_verify_checkout('evt_one','cs_test_one');
select public.commerce_verify_checkout('evt_one','cs_test_one');
do $$ begin
  if (select count(*) from public.commerce_webhook_events) <> 1 then raise exception 'Duplicate event'; end if;
  if (select verified from public.commerce_checkouts where session_id='cs_test_two') then raise exception 'Wrong checkout verified'; end if;
  begin
    perform public.commerce_verify_checkout('evt_one','cs_test_two');
    raise exception 'Duplicate event mismatch was allowed';
  exception when raise_exception then
    if sqlerrm <> 'Event registration mismatch' then raise; end if;
  end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
  if (select count(*) from public.commerce_checkouts) <> 1 then raise exception 'RLS leak'; end if;
  if not exists(select 1 from public.commerce_checkouts where session_id='cs_test_one') then raise exception 'Owner cannot read'; end if;
  if exists(select 1 from public.commerce_checkouts where session_id='cs_test_two') then raise exception 'Cross-user read'; end if;
  begin
    update public.commerce_checkouts set verified=true;
    raise exception 'Browser write permitted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.commerce_verify_checkout('evt_fake','cs_test_two');
    raise exception 'Browser RPC permitted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform count(*) from public.commerce_checkouts;
    raise exception 'Anonymous read permitted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
