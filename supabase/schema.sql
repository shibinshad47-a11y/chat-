-- ============================================================
-- LOTTA Chat App — Complete Supabase Database Schema
-- Run this entire file in Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- 1. Extensions
create extension if not exists "pgcrypto";

-- 2. Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text unique not null,
  display_name text not null default '',
  avatar_url text,
  is_onboarded boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint valid_indian_phone check (phone ~ '^\+91[6-9][0-9]{9}$')
);

-- 3. Search rate limit log (prevents phone number enumeration)
create table if not exists public.search_rate_limits (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  searched_at timestamptz not null default now()
);
create index if not exists idx_search_rate_limits_user_time
  on public.search_rate_limits(user_id, searched_at desc);

-- 4. Conversations table (always ordered: participant_a < participant_b)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  participant_a uuid not null references public.profiles(id) on delete cascade,
  participant_b uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  initiated_by uuid not null references public.profiles(id) on delete cascade,
  blocked_by uuid references public.profiles(id) on delete set null,
  last_message_text text,
  last_message_type text check (last_message_type in ('text', 'image', 'voice')),
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  constraint ordered_participants check (participant_a < participant_b),
  constraint unique_participant_pair unique (participant_a, participant_b)
);

create index if not exists idx_conversations_participant_a on public.conversations(participant_a);
create index if not exists idx_conversations_participant_b on public.conversations(participant_b);
create index if not exists idx_conversations_last_msg_at on public.conversations(last_message_at desc nulls last);

-- 5. Messages table
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'text' check (type in ('text', 'image', 'voice')),
  body text,
  media_path text,
  media_duration_sec integer,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint message_has_content check (
    (type = 'text' and coalesce(trim(body), '') <> '')
    or (type in ('image', 'voice') and media_path is not null)
  )
);

create index if not exists idx_messages_conversation_created
  on public.messages(conversation_id, created_at asc);
create index if not exists idx_messages_unread
  on public.messages(conversation_id, sender_id) where read_at is null;

-- 6. Trigger: keep conversations.last_message_* updated
create or replace function public.handle_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set
    last_message_text = case
      when new.type = 'image' then coalesce(nullif(trim(new.body), ''), 'Photo')
      when new.type = 'voice' then 'Voice message'
      else left(new.body, 140)
    end,
    last_message_type = new.type,
    last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_on_message_insert on public.messages;
create trigger trg_on_message_insert
  after insert on public.messages
  for each row execute function public.handle_new_message();

-- 7. Trigger: auto-create profile row when a new auth user signs up with phone
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_phone text;
begin
  if new.phone is not null then
    normalized_phone := case
      when new.phone like '+%' then new.phone
      else '+' || new.phone
    end;
    if normalized_phone ~ '^\+91[6-9][0-9]{9}$' then
      insert into public.profiles (id, phone)
      values (new.id, normalized_phone)
      on conflict (id) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_on_auth_user_created on auth.users;
create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 8. Helper function: check if current user shares a conversation with target_id
create or replace function public.shares_conversation_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversations c
    where (c.participant_a = auth.uid() and c.participant_b = target_user_id)
       or (c.participant_b = auth.uid() and c.participant_a = target_user_id)
  );
$$;

-- ============================================================
-- 9. Row Level Security (RLS) — STRICTLY ENABLED
-- ============================================================
alter table public.profiles enable row level security;
alter table public.search_rate_limits enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Profiles: users can ONLY read their own profile OR users they share a chat with
drop policy if exists "profiles_select_self_or_contact" on public.profiles;
create policy "profiles_select_self_or_contact"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.shares_conversation_with(id));

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Search rate limits: no direct client access (RPC only)
drop policy if exists "search_rate_limits_deny_all" on public.search_rate_limits;
create policy "search_rate_limits_deny_all"
  on public.search_rate_limits for all
  to authenticated
  using (false)
  with check (false);

-- Conversations: participants only
drop policy if exists "conversations_select_participants" on public.conversations;
create policy "conversations_select_participants"
  on public.conversations for select
  to authenticated
  using (auth.uid() = participant_a or auth.uid() = participant_b);

drop policy if exists "conversations_insert_via_participant" on public.conversations;
create policy "conversations_insert_via_participant"
  on public.conversations for insert
  to authenticated
  with check (
    (auth.uid() = participant_a or auth.uid() = participant_b)
    and initiated_by = auth.uid()
    and status = 'pending'
  );

drop policy if exists "conversations_update_participants" on public.conversations;
create policy "conversations_update_participants"
  on public.conversations for update
  to authenticated
  using (auth.uid() = participant_a or auth.uid() = participant_b)
  with check (auth.uid() = participant_a or auth.uid() = participant_b);

-- Messages: participants only; block sending if conversation is blocked
drop policy if exists "messages_select_participants" on public.messages;
create policy "messages_select_participants"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
    )
  );

drop policy if exists "messages_insert_allowed" on public.messages;
create policy "messages_insert_allowed"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
        and (
          c.status = 'accepted'
          or (c.status = 'pending' and c.initiated_by = auth.uid())
        )
    )
  );

drop policy if exists "messages_update_read_by_recipient" on public.messages;
create policy "messages_update_read_by_recipient"
  on public.messages for update
  to authenticated
  using (
    sender_id <> auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
    )
  )
  with check (sender_id <> auth.uid());

-- ============================================================
-- 10. Secure RPC Functions
-- ============================================================

-- Rate-limited exact phone search (NEVER returns lists of users)
create or replace function public.search_user_by_phone(p_phone text)
returns table (
  id uuid,
  phone text,
  display_name text,
  avatar_url text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  recent_count integer;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_phone !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'Invalid Indian mobile number';
  end if;

  -- Clean up logs older than 24 hours opportunistically
  delete from public.search_rate_limits
  where user_id = caller_id and searched_at < now() - interval '24 hours';

  -- Enforce max 15 searches per hour per user
  select count(*) into recent_count
  from public.search_rate_limits
  where user_id = caller_id and searched_at >= now() - interval '1 hour';

  if recent_count >= 15 then
    raise exception 'Search limit reached. Please wait a bit and try again.';
  end if;

  insert into public.search_rate_limits (user_id) values (caller_id);

  return query
  select p.id, p.phone, p.display_name, p.avatar_url
  from public.profiles p
  where p.phone = p_phone
    and p.id <> caller_id
  limit 1;
end;
$$;

-- Create or fetch a 1:1 conversation safely
create or replace function public.get_or_create_conversation(p_target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  p_a uuid;
  p_b uuid;
  conv_id uuid;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;
  if p_target_user_id is null or p_target_user_id = caller_id then
    raise exception 'Invalid target user';
  end if;
  if not exists (select 1 from public.profiles where id = p_target_user_id) then
    raise exception 'User not found';
  end if;

  if caller_id < p_target_user_id then
    p_a := caller_id;
    p_b := p_target_user_id;
  else
    p_a := p_target_user_id;
    p_b := caller_id;
  end if;

  select id into conv_id
  from public.conversations
  where participant_a = p_a and participant_b = p_b;

  if conv_id is not null then
    return conv_id;
  end if;

  insert into public.conversations (participant_a, participant_b, status, initiated_by)
  values (p_a, p_b, 'pending', caller_id)
  returning id into conv_id;

  return conv_id;
end;
$$;

-- Accept, block, or unblock a conversation
create or replace function public.respond_to_conversation(p_conversation_id uuid, p_action text)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  conv public.conversations;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into conv
  from public.conversations
  where id = p_conversation_id
    and (participant_a = caller_id or participant_b = caller_id);

  if not found then
    raise exception 'Conversation not found';
  end if;

  if p_action = 'accept' then
    if conv.status = 'blocked' then
      raise exception 'Conversation is blocked';
    end if;
    if conv.initiated_by = caller_id then
      raise exception 'Only the recipient can accept a chat request';
    end if;
    update public.conversations
    set status = 'accepted', blocked_by = null
    where id = p_conversation_id
    returning * into conv;

  elsif p_action = 'block' then
    update public.conversations
    set status = 'blocked', blocked_by = caller_id
    where id = p_conversation_id
    returning * into conv;

  elsif p_action = 'unblock' then
    if conv.blocked_by is distinct from caller_id then
      raise exception 'Only the person who blocked can unblock';
    end if;
    update public.conversations
    set status = 'accepted', blocked_by = null
    where id = p_conversation_id
    returning * into conv;

  else
    raise exception 'Invalid action';
  end if;

  return conv;
end;
$$;

-- Mark all unread messages from the other user in a conversation as read
create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  updated_count integer;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1 from public.conversations
    where id = p_conversation_id
      and (participant_a = caller_id or participant_b = caller_id)
  ) then
    raise exception 'Conversation not found';
  end if;

  update public.messages
  set read_at = now()
  where conversation_id = p_conversation_id
    and sender_id <> caller_id
    and read_at is null;

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

-- Fetch chat list with other participant profile and unread count
create or replace function public.get_my_conversations()
returns table (
  id uuid,
  status text,
  initiated_by uuid,
  blocked_by uuid,
  last_message_text text,
  last_message_type text,
  last_message_at timestamptz,
  created_at timestamptz,
  unread_count bigint,
  other_user_id uuid,
  other_user_phone text,
  other_user_name text,
  other_user_avatar_url text,
  other_user_last_seen_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.status,
    c.initiated_by,
    c.blocked_by,
    c.last_message_text,
    c.last_message_type,
    c.last_message_at,
    c.created_at,
    (
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.read_at is null
    ) as unread_count,
    p.id as other_user_id,
    p.phone as other_user_phone,
    p.display_name as other_user_name,
    p.avatar_url as other_user_avatar_url,
    p.last_seen_at as other_user_last_seen_at
  from public.conversations c
  join public.profiles p
    on p.id = case
      when c.participant_a = auth.uid() then c.participant_b
      else c.participant_a
    end
  where c.participant_a = auth.uid() or c.participant_b = auth.uid()
  order by coalesce(c.last_message_at, c.created_at) desc;
$$;

-- ============================================================
-- 11. Storage Buckets & Policies
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  false, -- private bucket, accessed via signed URLs
  15728640, -- 15 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav']
)
on conflict (id) do nothing;

-- Avatars policies
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Chat media policies (path format: {conversation_id}/{filename})
drop policy if exists "chat_media_participant_read" on storage.objects;
create policy "chat_media_participant_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-media'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
    )
  );

drop policy if exists "chat_media_participant_insert" on storage.objects;
create policy "chat_media_participant_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.participant_a = auth.uid() or c.participant_b = auth.uid())
        and (
          c.status = 'accepted'
          or (c.status = 'pending' and c.initiated_by = auth.uid())
        )
    )
  );

-- ============================================================
-- 12. Realtime Publication
-- ============================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end $$;
