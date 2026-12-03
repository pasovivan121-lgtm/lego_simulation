-- =============================================================================
-- BrickSim Studio — Team Workspace Schema (Supabase / PostgreSQL)
-- =============================================================================
-- Run this once in the Supabase SQL editor (or `supabase db push`).
-- It creates the full multi-tenant schema, the profile trigger, the invite-code
-- RPCs, STRICT Row Level Security on every table and the isolated
-- `project-assets` storage bucket.
--
-- Security model:
--   * Passwords live ONLY in auth.users (GoTrue, bcrypt). Nothing here stores
--     or hashes a password.
--   * `anon` can read/write nothing: every policy is `to authenticated`.
--   * Teams are invisible to non-members (no SELECT on teams for outsiders),
--     so invite codes cannot be scraped; joining goes through a
--     SECURITY DEFINER function that validates the code server-side.
--   * All membership checks go through SECURITY DEFINER helpers, which avoids
--     the classic "infinite recursion detected in policy for team_members".
--
-- Also enable in Dashboard → Authentication → Providers → Email:
--   * "Confirm email" and, under Policies, minimum password length 8 with
--     "letters, digits and symbols" required.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. PROFILES (one row per auth user, created by a trigger)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null unique,
  display_name  text not null,
  avatar_color  text not null default '#f59e0b',
  role          text not null default 'student'
                check (role in ('student', 'coach', 'captain')),
  created_at    timestamptz not null default now()
);

/**
 * Auto-provision a profile for every new auth user.
 * Username is derived from the email local part, sanitised and de-duplicated;
 * one can never collide because the loop appends a numeric suffix.
 */
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username  text;
  final_username text;
  suffix         int := 0;
begin
  base_username := lower(regexp_replace(split_part(coalesce(new.email, ''), '@', 1), '[^a-z0-9_]', '', 'g'));
  if length(base_username) < 3 then
    base_username := 'builder_' || substr(new.id::text, 1, 8);
  end if;

  final_username := base_username;
  while exists (select 1 from public.profiles p where p.username = final_username) loop
    suffix := suffix + 1;
    final_username := base_username || '_' || suffix;
  end loop;

  insert into public.profiles (id, username, display_name, avatar_color)
  values (
    new.id,
    final_username,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), base_username),
    coalesce(nullif(new.raw_user_meta_data ->> 'avatar_color', ''), '#f59e0b')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 2. TEAMS, MEMBERS, PROJECTS, FILES & CHAT
-- -----------------------------------------------------------------------------
create table if not exists public.teams (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(trim(name)) between 2 and 60),
  description  text default '',
  avatar_url   text,
  competition  text default 'Robotics for Bulgaria 2026/2027',
  invite_code  text not null unique,
  created_by   uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id    uuid not null references public.teams (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null default 'member' check (role in ('captain', 'member')),
  joined_at  timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table if not exists public.projects (
  id             uuid primary key default gen_random_uuid(),
  team_id        uuid not null references public.teams (id) on delete cascade,
  name           text not null default 'Untitled Project',
  preset         text default 'rfb-2026',
  table_config   jsonb not null default '{}'::jsonb,
  mat_url        text,
  mission_models jsonb not null default '[]'::jsonb,
  robot_config   jsonb not null default '{}'::jsonb,
  updated_at     timestamptz not null default now(),
  created_at     timestamptz not null default now()
);
create index if not exists projects_team_id_idx on public.projects (team_id);

create table if not exists public.project_files (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  filename    text not null,
  content     text not null default '',
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now(),
  unique (project_id, filename)
);
create index if not exists project_files_project_idx on public.project_files (project_id);

create table if not exists public.team_messages (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  content     text not null check (char_length(content) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists team_messages_team_idx on public.team_messages (team_id, created_at desc);

-- keep updated_at honest on every write
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

drop trigger if exists project_files_touch on public.project_files;
create trigger project_files_touch before update on public.project_files
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 3. SECURITY HELPERS (SECURITY DEFINER: no RLS recursion, no data leaks)
-- -----------------------------------------------------------------------------
create or replace function public.is_team_member(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team and tm.user_id = auth.uid()
  );
$$;

create or replace function public.is_team_captain(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team and tm.user_id = auth.uid() and tm.role = 'captain'
  );
$$;

create or replace function public.shares_team_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members a
    join public.team_members b on b.team_id = a.team_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

revoke all on function public.is_team_member(uuid) from anon;
revoke all on function public.is_team_captain(uuid) from anon;
revoke all on function public.shares_team_with(uuid) from anon;

-- 8-character invite code, alphabet without ambiguous characters (no O/0/I/1)
create or replace function public.generate_invite_code()
returns text
language plpgsql
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result   text := '';
  i        int;
begin
  for i in 1..8 loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return result;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. RPCs (the only way to join a team, so codes cannot be enumerated)
-- -----------------------------------------------------------------------------
create or replace function public.create_team(
  p_name        text,
  p_competition text default 'Robotics for Bulgaria 2026/2027',
  p_description text default ''
)
returns public.teams
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
  v_code text;
  v_tries int := 0;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  loop
    v_code := public.generate_invite_code();
    exit when not exists (select 1 from public.teams where invite_code = v_code);
    v_tries := v_tries + 1;
    if v_tries > 25 then
      raise exception 'Could not allocate an invite code';
    end if;
  end loop;

  insert into public.teams (name, description, competition, invite_code, created_by)
  values (trim(p_name), coalesce(p_description, ''), p_competition, v_code, auth.uid())
  returning * into v_team;

  insert into public.team_members (team_id, user_id, role)
  values (v_team.id, auth.uid(), 'captain')
  on conflict do nothing;

  return v_team;
end;
$$;

/**
 * Joining is code-only: the code is checked inside a SECURITY DEFINER function,
 * so a non-member can never SELECT the teams table to harvest invite codes.
 */
create or replace function public.join_team_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if p_code is null or char_length(trim(p_code)) <> 8 then
    raise exception 'Invite code must be 8 characters' using errcode = '22023';
  end if;

  select id into v_team_id
  from public.teams
  where invite_code = upper(trim(p_code));

  if v_team_id is null then
    raise exception 'Invalid invite code' using errcode = 'P0002';
  end if;

  insert into public.team_members (team_id, user_id, role)
  values (v_team_id, auth.uid(), 'member')
  on conflict (team_id, user_id) do nothing;

  return v_team_id;
end;
$$;

create or replace function public.regenerate_invite_code(p_team uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_tries int := 0;
begin
  if not public.is_team_captain(p_team) then
    raise exception 'Only the team captain can rotate the invite code'
      using errcode = '42501';
  end if;

  loop
    v_code := public.generate_invite_code();
    exit when not exists (select 1 from public.teams where invite_code = v_code);
    v_tries := v_tries + 1;
    if v_tries > 25 then
      raise exception 'Could not allocate an invite code';
    end if;
  end loop;

  update public.teams set invite_code = v_code where id = p_team;
  return v_code;
end;
$$;

create or replace function public.remove_team_member(p_team uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_team_captain(p_team) then
    raise exception 'Only the team captain can remove members' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'Captains cannot remove themselves; transfer the team instead'
      using errcode = '22023';
  end if;
  delete from public.team_members where team_id = p_team and user_id = p_user;
end;
$$;

create or replace function public.leave_team(p_team uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.team_members
  where team_id = p_team and user_id = auth.uid() and role <> 'captain';
$$;

grant execute on function public.create_team(text, text, text) to authenticated;
grant execute on function public.join_team_by_code(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.remove_team_member(uuid, uuid) to authenticated;
grant execute on function public.leave_team(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- -----------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.teams         enable row level security;
alter table public.team_members  enable row level security;
alter table public.projects      enable row level security;
alter table public.project_files enable row level security;
alter table public.team_messages enable row level security;

-- Belt and braces: no policy grants anything to `anon`.
revoke all on public.profiles, public.teams, public.team_members,
  public.projects, public.project_files, public.team_messages from anon;

-- ---------- profiles ----------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_team_with(id));

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------- teams ----------
-- Outsiders have NO select: invite codes cannot be scraped.
drop policy if exists teams_select_member on public.teams;
create policy teams_select_member on public.teams
  for select to authenticated
  using (public.is_team_member(id));

drop policy if exists teams_update_captain on public.teams;
create policy teams_update_captain on public.teams
  for update to authenticated
  using (public.is_team_captain(id))
  with check (public.is_team_captain(id));

drop policy if exists teams_delete_captain on public.teams;
create policy teams_delete_captain on public.teams
  for delete to authenticated
  using (public.is_team_captain(id));

-- (no INSERT policy: teams are created through public.create_team())

-- ---------- team_members ----------
drop policy if exists team_members_select on public.team_members;
create policy team_members_select on public.team_members
  for select to authenticated
  using (public.is_team_member(team_id));

drop policy if exists team_members_insert_self on public.team_members;
create policy team_members_insert_self on public.team_members
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_team_member(team_id));

drop policy if exists team_members_delete_captain on public.team_members;
create policy team_members_delete_captain on public.team_members
  for delete to authenticated
  using (public.is_team_captain(team_id) or user_id = auth.uid());

-- ---------- projects ----------
drop policy if exists projects_select_member on public.projects;
create policy projects_select_member on public.projects
  for select to authenticated
  using (public.is_team_member(team_id));

drop policy if exists projects_insert_member on public.projects;
create policy projects_insert_member on public.projects
  for insert to authenticated
  with check (public.is_team_member(team_id));

drop policy if exists projects_update_member on public.projects;
create policy projects_update_member on public.projects
  for update to authenticated
  using (public.is_team_member(team_id))
  with check (public.is_team_member(team_id));

drop policy if exists projects_delete_member on public.projects;
create policy projects_delete_member on public.projects
  for delete to authenticated
  using (public.is_team_member(team_id));

-- ---------- project_files ----------
drop policy if exists project_files_select_member on public.project_files;
create policy project_files_select_member on public.project_files
  for select to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and public.is_team_member(p.team_id)
  ));

drop policy if exists project_files_write_member on public.project_files;
create policy project_files_write_member on public.project_files
  for insert to authenticated
  with check (exists (
    select 1 from public.projects p
    where p.id = project_id and public.is_team_member(p.team_id)
  ));

drop policy if exists project_files_update_member on public.project_files;
create policy project_files_update_member on public.project_files
  for update to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and public.is_team_member(p.team_id)
  ))
  with check (exists (
    select 1 from public.projects p
    where p.id = project_id and public.is_team_member(p.team_id)
  ));

drop policy if exists project_files_delete_member on public.project_files;
create policy project_files_delete_member on public.project_files
  for delete to authenticated
  using (exists (
    select 1 from public.projects p
    where p.id = project_id and public.is_team_member(p.team_id)
  ));

-- ---------- team_messages ----------
drop policy if exists team_messages_select_member on public.team_messages;
create policy team_messages_select_member on public.team_messages
  for select to authenticated
  using (public.is_team_member(team_id));

drop policy if exists team_messages_insert_self on public.team_messages;
create policy team_messages_insert_self on public.team_messages
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_team_member(team_id));

drop policy if exists team_messages_delete_own on public.team_messages;
create policy team_messages_delete_own on public.team_messages
  for delete to authenticated
  using (user_id = auth.uid() or public.is_team_captain(team_id));

-- -----------------------------------------------------------------------------
-- 6. STORAGE: private `project-assets` bucket, {team_id}/{project_id}/{file}
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('project-assets', 'project-assets', false)
on conflict (id) do nothing;

drop policy if exists project_assets_read on storage.objects;
create policy project_assets_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-assets'
    and public.is_team_member(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists project_assets_insert on storage.objects;
create policy project_assets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-assets'
    and public.is_team_member(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists project_assets_update on storage.objects;
create policy project_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'project-assets'
    and public.is_team_member(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'project-assets'
    and public.is_team_member(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists project_assets_delete on storage.objects;
create policy project_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-assets'
    and public.is_team_member(((storage.foldername(name))[1])::uuid)
  );

-- -----------------------------------------------------------------------------
-- 7. REALTIME (team chat + live project/robot sync)
-- -----------------------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.team_messages;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.projects;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.project_files;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.team_members;
  exception when duplicate_object then null;
  end;
end $$;
