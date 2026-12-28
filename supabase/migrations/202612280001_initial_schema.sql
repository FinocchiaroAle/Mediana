-- Meridiana Initial Schema: profiles, friendships, blocks, match_results, achievements, saves

create extension if not exists pgcrypto;

-- 1. Public player profiles (never stores email!)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  avatar jsonb not null default '{"shape":"circle","color":"biscotto","symbol":"sun"}'::jsonb,
  friend_code text not null unique check (friend_code ~ '^MRD-[A-Z0-9]{6}$'),
  level integer not null default 1 check (level >= 1),
  xp integer not null default 0 check (xp >= 0),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_username_lower_idx on public.profiles (lower(username));

-- 2. Blocks (must precede friendships trigger)
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- 3. Friendships: strictly ONE canonical row per unordered user pair
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

create unique index if not exists friendships_canonical_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- Enforce block rejection and max 20 pending outgoing requests rate limit
create or replace function public.enforce_friendship_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pending_count integer;
begin
  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = new.requester_id and b.blocked_id = new.addressee_id)
       or (b.blocker_id = new.addressee_id and b.blocked_id = new.requester_id)
  ) then
    raise exception 'Friendship disallowed due to active block' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' and new.status = 'pending' then
    select count(*) into pending_count
    from public.friendships f
    where f.requester_id = new.requester_id and f.status = 'pending';

    if pending_count >= 20 then
      raise exception 'Pending friend request limit reached (max 20)' using errcode = 'P0001';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_friendship_rules on public.friendships;
create trigger trg_enforce_friendship_rules
  before insert or update on public.friendships
  for each row execute function public.enforce_friendship_rules();

-- Remove any friendship automatically when a block is created
create or replace function public.cleanup_friendship_on_block()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.friendships f
  where least(f.requester_id, f.addressee_id) = least(new.blocker_id, new.blocked_id)
    and greatest(f.requester_id, f.addressee_id) = greatest(new.blocker_id, new.blocked_id);
  return new;
end;
$$;

drop trigger if exists trg_cleanup_friendship_on_block on public.blocks;
create trigger trg_cleanup_friendship_on_block
  after insert on public.blocks
  for each row execute function public.cleanup_friendship_on_block();

-- 4. Match results (device-reported, idempotent per client_match_id; friends-only leaderboard)
create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_match_id text not null,
  mode text not null check (mode in ('solitaire', '2p', '3p', '4p')),
  outcome text not null check (outcome in ('won', 'lost', 'drawn')),
  sigilli integer not null check (sigilli >= 0 and sigilli <= 50),
  duration_sec integer not null check (duration_sec >= 0 and duration_sec <= 7200),
  best_combo text not null default '',
  played_at timestamptz not null default now(),
  unique (user_id, client_match_id)
);

-- 5. Unlocked achievements
create table if not exists public.achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

-- 6. Private cloud saves (settings, unlocks, active match, version)
create table if not exists public.saves (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  unlocks jsonb not null default '{}'::jsonb,
  active_match jsonb,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);
