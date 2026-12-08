-- Gry dla dzieci: schemat bazy dla Supabase
-- Uruchom całość raz w Supabase: SQL Editor → New query → wklej → Run.
-- Skrypt można bezpiecznie uruchomić ponownie.

-- ============ Profile graczy ============
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Gracz',
  created_at   timestamptz not null default now()
);

-- Profil zakłada się automatycznie przy pierwszym logowaniu (imię z konta Google).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      split_part(new.raw_user_meta_data ->> 'full_name', ' ', 1),
      split_part(new.email, '@', 1),
      'Gracz'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ Rozegrane rundy ============
create table if not exists public.rounds (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game       text not null check (game in ('fiszki', 'mapa')),
  mode       text not null default '',          -- np. 'words', 'months', 'eu:fill:pl'
  total      int  not null check (total between 0 and 500),
  correct    int  not null check (correct between 0 and 500),
  points     int  not null check (points between 0 and 10000),
  created_at timestamptz not null default now()
);
create index if not exists rounds_user_idx on public.rounds (user_id, created_at desc);

-- ============ Pojedyncze odpowiedzi (do statystyk trudnych słów/krajów) ============
create table if not exists public.answers (
  id         bigint generated always as identity primary key,
  round_id   bigint not null references public.rounds (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game       text not null check (game in ('fiszki', 'mapa')),
  item       text not null check (length(item) <= 100),   -- polskie słowo albo kod kraju
  correct    boolean not null,
  typed      text check (length(typed) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists answers_user_idx on public.answers (user_id, game, item);

-- ============ Widoki (działają z uprawnieniami gracza, więc RLS obowiązuje) ============
create or replace view public.my_totals
with (security_invoker = true) as
select user_id,
       game,
       count(*)::int                  as rounds,
       coalesce(sum(points), 0)::int  as points,
       coalesce(sum(correct), 0)::int as correct,
       coalesce(sum(total), 0)::int   as answered,
       max(created_at)                as last_played
from public.rounds
group by user_id, game;

create or replace view public.my_item_stats
with (security_invoker = true) as
select user_id,
       game,
       item,
       count(*)::int                              as seen,
       count(*) filter (where not correct)::int   as wrong,
       max(created_at)                            as last_seen
from public.answers
group by user_id, game, item;

-- ============ Reguły dostępu: każdy widzi i dopisuje tylko swoje ============
alter table public.profiles enable row level security;
alter table public.rounds   enable row level security;
alter table public.answers  enable row level security;

drop policy if exists "profil: odczyt własnego"  on public.profiles;
drop policy if exists "profil: zmiana własnego"  on public.profiles;
create policy "profil: odczyt własnego" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profil: zmiana własnego" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "rundy: odczyt własnych" on public.rounds;
drop policy if exists "rundy: zapis własnych"  on public.rounds;
create policy "rundy: odczyt własnych" on public.rounds
  for select to authenticated using (user_id = (select auth.uid()));
create policy "rundy: zapis własnych" on public.rounds
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "odpowiedzi: odczyt własnych" on public.answers;
drop policy if exists "odpowiedzi: zapis własnych"  on public.answers;
create policy "odpowiedzi: odczyt własnych" on public.answers
  for select to authenticated using (user_id = (select auth.uid()));
create policy "odpowiedzi: zapis własnych" on public.answers
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.rounds r where r.id = round_id and r.user_id = (select auth.uid()))
  );

-- Uprawnienia: goście (anon) nie mają dostępu do niczego; zalogowani tylko przez reguły powyżej.
revoke all on public.profiles, public.rounds, public.answers, public.my_totals, public.my_item_stats from anon;
grant select, update (display_name) on public.profiles to authenticated;
grant select, insert on public.rounds, public.answers to authenticated;
grant select on public.my_totals, public.my_item_stats to authenticated;
