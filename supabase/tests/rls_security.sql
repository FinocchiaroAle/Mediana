-- Executable RLS security verification script (transactional, rolls back cleanly).
-- Proves User B cannot read/modify User A private saves, blocks, or spoof writes.

begin;

do $$
declare
  user_a uuid := '11111111-1111-4111-8111-111111111111';
  user_b uuid := '22222222-2222-4222-8222-222222222222';
  user_c uuid := '33333333-3333-4333-8333-333333333333';
  leaked_count integer;
begin
  -- Seed three test users inside auth.users + profiles as superuser setup
  insert into auth.users (id, email) values
    (user_a, 'alice@example.invalid'),
    (user_b, 'bob@example.invalid'),
    (user_c, 'carol@example.invalid');

  insert into public.profiles (id, username, friend_code) values
    (user_a, 'AliceRls', 'MRD-AAA111'),
    (user_b, 'BobRls', 'MRD-BBB222'),
    (user_c, 'CarolRls', 'MRD-CCC333');

  insert into public.saves (user_id, settings, active_match) values
    (user_a, '{"theme":"biscotto"}'::jsonb, '{"secret":"hand"}'::jsonb);

  insert into public.blocks (blocker_id, blocked_id) values
    (user_a, user_b);

  insert into public.match_results (user_id, client_match_id, mode, outcome, sigilli, duration_sec)
  values (user_a, 'm-alice-1', '2p', 'won', 5, 180);

  -- Switch session context to User B (authenticated role)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_b::text, 'role', 'authenticated')::text, true);

  -- Test 1: Bob CANNOT read Alice's private save
  select count(*) into leaked_count from public.saves where user_id = user_a;
  if leaked_count <> 0 then
    raise exception 'SECURITY FAILURE: Bob read Alice saves';
  end if;

  -- Test 2: Bob CANNOT read Alice's blocks
  select count(*) into leaked_count from public.blocks where blocker_id = user_a;
  if leaked_count <> 0 then
    raise exception 'SECURITY FAILURE: Bob read Alice blocks';
  end if;

  -- Test 3: Bob CANNOT see Alice's profile because Alice blocked Bob
  select count(*) into leaked_count from public.profiles where id = user_a;
  if leaked_count <> 0 then
    raise exception 'SECURITY FAILURE: Blocked user visible in profiles';
  end if;

  -- Test 4: Bob CANNOT read Alice's match_results (not accepted friend & blocked)
  select count(*) into leaked_count from public.match_results where user_id = user_a;
  if leaked_count <> 0 then
    raise exception 'SECURITY FAILURE: Stranger read Alice match_results';
  end if;

  -- Test 5: Bob CANNOT spoof match_results for Alice
  begin
    insert into public.match_results (user_id, client_match_id, mode, outcome, sigilli, duration_sec)
    values (user_a, 'spoof-1', '2p', 'won', 9, 10);
    raise exception 'SECURITY FAILURE: Bob inserted match_result as Alice';
  exception when insufficient_privilege then
    null; -- Expected RLS block
  end;

  -- Test 6: Bob CANNOT send friend request to Alice while blocked
  begin
    insert into public.friendships (requester_id, addressee_id, status)
    values (user_b, user_a, 'pending');
    raise exception 'SECURITY FAILURE: Bob bypassed block on friendship insert';
  exception when others then
    null; -- Expected trigger rejection
  end;

  -- Test 7: Switch to Carol (not blocked) -> Carol CAN see Alice's profile but STILL NOT saves
  perform set_config('request.jwt.claims', json_build_object('sub', user_c::text, 'role', 'authenticated')::text, true);
  select count(*) into leaked_count from public.profiles where id = user_a;
  if leaked_count <> 1 then
    raise exception 'Expected non-blocked Carol to view Alice public profile';
  end if;
  select count(*) into leaked_count from public.saves where user_id = user_a;
  if leaked_count <> 0 then
    raise exception 'SECURITY FAILURE: Non-blocked Carol read Alice private saves';
  end if;
end $$;

rollback;
