-- Meridiana Strict Row Level Security & Account Deletion RPC

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.blocks enable row level security;
alter table public.blocks force row level security;

alter table public.friendships enable row level security;
alter table public.friendships force row level security;

alter table public.match_results enable row level security;
alter table public.match_results force row level security;

alter table public.achievements enable row level security;
alter table public.achievements force row level security;

alter table public.saves enable row level security;
alter table public.saves force row level security;

-- Helper: returns true if users A and B have no active block between them
create or replace function public.not_blocked(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.blocks b
    where (b.blocker_id = user_a and b.blocked_id = user_b)
       or (b.blocker_id = user_b and b.blocked_id = user_a)
  );
$$;

-- Helper: true if viewer and target are accepted, non-blocked friends
create or replace function public.is_friend(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.not_blocked(user_a, user_b)
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and least(f.requester_id, f.addressee_id) = least(user_a, user_b)
        and greatest(f.requester_id, f.addressee_id) = greatest(user_a, user_b)
    );
$$;

-- PROFILES: visible to self or non-blocked authenticated players; writable only by self
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (auth.uid() = id or public.not_blocked(auth.uid(), id));

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- BLOCKS: completely private to blocker_id
drop policy if exists blocks_select_own on public.blocks;
create policy blocks_select_own on public.blocks
  for select to authenticated
  using (auth.uid() = blocker_id);

drop policy if exists blocks_insert_own on public.blocks;
create policy blocks_insert_own on public.blocks
  for insert to authenticated
  with check (auth.uid() = blocker_id);

drop policy if exists blocks_delete_own on public.blocks;
create policy blocks_delete_own on public.blocks
  for delete to authenticated
  using (auth.uid() = blocker_id);

-- FRIENDSHIPS: visible only to the two participants; addressee updates status; requester creates pending
drop policy if exists friendships_select_participants on public.friendships;
create policy friendships_select_participants on public.friendships
  for select to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists friendships_insert_requester on public.friendships;
create policy friendships_insert_requester on public.friendships
  for insert to authenticated
  with check (auth.uid() = requester_id and status = 'pending');

drop policy if exists friendships_update_addressee on public.friendships;
create policy friendships_update_addressee on public.friendships
  for update to authenticated
  using (auth.uid() = addressee_id)
  with check (auth.uid() = addressee_id and status in ('accepted', 'declined'));

drop policy if exists friendships_delete_participants on public.friendships;
create policy friendships_delete_participants on public.friendships
  for delete to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- MATCH_RESULTS & ACHIEVEMENTS: readable by self or accepted friends; writable strictly by self
drop policy if exists match_results_select on public.match_results;
create policy match_results_select on public.match_results
  for select to authenticated
  using (auth.uid() = user_id or public.is_friend(auth.uid(), user_id));

drop policy if exists match_results_insert_own on public.match_results;
create policy match_results_insert_own on public.match_results
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists achievements_select on public.achievements;
create policy achievements_select on public.achievements
  for select to authenticated
  using (auth.uid() = user_id or public.is_friend(auth.uid(), user_id));

drop policy if exists achievements_insert_own on public.achievements;
create policy achievements_insert_own on public.achievements
  for insert to authenticated
  with check (auth.uid() = user_id);

-- SAVES: strictly private to owner
drop policy if exists saves_own_all on public.saves;
create policy saves_own_all on public.saves
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Secure account self-deletion RPC (cascades from auth.users -> profiles -> all child tables)
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
