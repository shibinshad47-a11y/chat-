-- ============================================================
-- LOTTA / CHAT App — Complete Supabase Database Schema
-- Safe to run on a fresh DB OR re-run to upgrade an existing DB.
-- Run in Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- 1. Extensions
create extension if not exists "pgcrypto";

-- 2. Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text unique not null,
  display_name text not null default '',
  username text unique,
  bio text not null default '',
  avatar_url text,
  discoverable_by_phone boolean not null default true,
  show_phone_number boolean not null default true,
  is_onboarded boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint valid_indian_phone check (phone ~ '^\+91[6-9][0-9]{9}$')
);

-- Upgrade existing profiles table safely if it already existed
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists discoverable_by_phone boolean not null default true;
alter table public.profiles add column if not exists show_phone_number boolean not null default true;

create unique index if not exists idx_profiles_username_lower
  on public.profiles(lower(username))
  where username is not null;

-- Add username format constraint if missing
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'valid_username_format'
  ) then
    alter table public.profiles
      add constraint valid_username_format
      check (username is null or username ~ '^[a-zA-Z0-9_]{3,24}$');
  end if;
end $$;

-- 3. Search rate limit log (prevents phone number enumeration)
create table if not exists public.search_rate_limits (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  searched_at timestamptz not null default now()
);
create index if not exists idx_search_rate_limits_user_time
  on public.search_rate_limits(user_id, searched_at desc);

-- 4. Friend requests table (prevents duplicate requests in either direction)
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friend_request_not_self check (sender_id <> receiver_id)
);

create unique index if not exists idx_friend_requests_unique_pair
  on public.friend_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id));
create index if not exists idx_friend_requests_receiver_status
  on public.friend_requests (receiver_id, status);
create index if not exists idx_friend_requests_sender_status
  on public.friend_requests (sender_id, status);

-- 5. Conversations table (always ordered: participant_a < participant_b)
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

-- 6. Messages table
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

-- 7. Trigger: keep conversations.last_message_* updated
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

-- 8. Helper: normalize Indian phone number to E.164 (+91XXXXXXXXXX)
create or replace function public.normalize_indian_phone(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  digits text;
begin
  if p_raw is null then
    return null;
  end if;
  digits := regexp_replace(p_raw, '\D', '', 'g');
  if length(digits) = 14 and left(digits, 4) = '0091' then
    digits := substring(digits from 5 for 10);
  elsif length(digits) = 12 and left(digits, 2) = '91' then
    digits := substring(digits from 3 for 10);
  elsif length(digits) = 11 and left(digits, 1) = '0' then
    digits := substring(digits from 2 for 10);
  end if;

  if digits ~ '^[6-9][0-9]{9}$' then
    return '+91' || digits;
  end if;
  return null;
end;
$$;

-- 9. Trigger: auto-create profile row when a new auth user signs up with phone
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_phone text;
  generated_username text;
begin
  if new.phone is not null then
    normalized_phone := public.normalize_indian_phone(new.phone);
    if normalized_phone is not null then
      generated_username := 'user_' || right(normalized_phone, 4) || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
      insert into public.profiles (id, phone, username)
      values (new.id, normalized_phone, generated_username)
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

-- 10. Helper function: check if current user shares a conversation with target_id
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
-- 11. Row Level Security (RLS) — STRICTLY ENABLED
-- ============================================================
alter table public.profiles enable row level security;
alter table public.search_rate_limits enable row level security;
alter table public.friend_requests enable row level security;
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

-- Friend requests: sender or receiver only
drop policy if exists "friend_requests_select_participants" on public.friend_requests;
create policy "friend_requests_select_participants"
  on public.friend_requests for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "friend_requests_insert_sender" on public.friend_requests;
create policy "friend_requests_insert_sender"
  on public.friend_requests for insert
  to authenticated
  with check (auth.uid() = sender_id and status = 'pending');

drop policy if exists "friend_requests_update_receiver" on public.friend_requests;
create policy "friend_requests_update_receiver"
  on public.friend_requests for update
  to authenticated
  using (auth.uid() = receiver_id)
  with check (auth.uid() = receiver_id);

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
-- 12. Secure RPC Functions
-- ============================================================

-- Drop old signature before creating upgraded return shape
drop function if exists public.search_user_by_phone(text);

-- Rate-limited exact phone search respecting discoverable_by_phone & show_phone_number
create or replace function public.search_user_by_phone(p_phone text)
returns table (
  id uuid,
  phone text,
  phone_visible boolean,
  display_name text,
  username text,
  bio text,
  avatar_url text,
  last_seen_at timestamptz,
  is_online boolean,
  friendship_id uuid,
  friendship_status text,
  conversation_id uuid,
  can_message boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  normalized text;
  recent_count integer;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  normalized := public.normalize_indian_phone(p_phone);
  if normalized is null then
    raise exception 'Invalid Indian mobile number';
  end if;

  -- Opportunistic cleanup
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
  with target as (
    select p.*
    from public.profiles p
    where p.phone = normalized
      and p.id <> caller_id
      and p.discoverable_by_phone = true
    limit 1
  ),
  fr as (
    select f.*
    from public.friend_requests f
    join target t on least(f.sender_id, f.receiver_id) = least(caller_id, t.id)
                 and greatest(f.sender_id, f.receiver_id) = greatest(caller_id, t.id)
    limit 1
  ),
  conv as (
    select c.*
    from public.conversations c
    join target t on c.participant_a = least(caller_id, t.id)
                 and c.participant_b = greatest(caller_id, t.id)
    limit 1
  )
  select
    t.id,
    case
      when t.show_phone_number or fr.status = 'accepted' then t.phone
      else null
    end as phone,
    (t.show_phone_number or coalesce(fr.status = 'accepted', false)) as phone_visible,
    t.display_name,
    t.username,
    t.bio,
    t.avatar_url,
    t.last_seen_at,
    (t.last_seen_at >= now() - interval '2 minutes') as is_online,
    fr.id as friendship_id,
    case
      when fr.id is null then 'none'
      when fr.status = 'accepted' then 'accepted'
      when fr.status = 'rejected' then 'rejected'
      when fr.sender_id = caller_id then 'pending_sent'
      else 'pending_received'
    end as friendship_status,
    conv.id as conversation_id,
    (coalesce(conv.status, '') <> 'blocked' and (fr.status = 'accepted' or conv.status = 'accepted')) as can_message
  from target t
  left join fr on true
  left join conv on true;
end;
$$;

-- Send a friend request (prevents duplicates & self requests)
create or replace function public.send_friend_request(p_target_user_id uuid)
returns public.friend_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  existing public.friend_requests;
  result public.friend_requests;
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

  select * into existing
  from public.friend_requests f
  where least(f.sender_id, f.receiver_id) = least(caller_id, p_target_user_id)
    and greatest(f.sender_id, f.receiver_id) = greatest(caller_id, p_target_user_id)
  limit 1;

  if found then
    if existing.status = 'pending' then
      raise exception 'A friend request is already pending between you two.';
    elsif existing.status = 'accepted' then
      raise exception 'You are already friends.';
    else
      -- Rejected previously: allow re-sending from caller
      update public.friend_requests
      set sender_id = caller_id,
          receiver_id = p_target_user_id,
          status = 'pending',
          updated_at = now()
      where id = existing.id
      returning * into result;
      return result;
    end if;
  end if;

  insert into public.friend_requests (sender_id, receiver_id, status)
  values (caller_id, p_target_user_id, 'pending')
  returning * into result;

  return result;
end;
$$;

-- Accept or reject a friend request (on accept, also creates/accepts the chat conversation)
create or replace function public.respond_friend_request(p_request_id uuid, p_action text)
returns public.friend_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  req public.friend_requests;
  p_a uuid;
  p_b uuid;
begin
  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into req
  from public.friend_requests
  where id = p_request_id
    and receiver_id = caller_id;

  if not found then
    raise exception 'Friend request not found or not authorized';
  end if;

  if p_action = 'accept' then
    update public.friend_requests
    set status = 'accepted', updated_at = now()
    where id = p_request_id
    returning * into req;

    p_a := least(req.sender_id, req.receiver_id);
    p_b := greatest(req.sender_id, req.receiver_id);

    insert into public.conversations (participant_a, participant_b, status, initiated_by)
    values (p_a, p_b, 'accepted', req.sender_id)
    on conflict (participant_a, participant_b) do update
      set status = case when conversations.status = 'blocked' then 'blocked' else 'accepted' end;

  elsif p_action = 'reject' then
    update public.friend_requests
    set status = 'rejected', updated_at = now()
    where id = p_request_id
    returning * into req;
  else
    raise exception 'Invalid action. Use accept or reject.';
  end if;

  return req;
end;
$$;

-- List caller's friend requests and friends
create or replace function public.get_my_friend_requests()
returns table (
  id uuid,
  sender_id uuid,
  receiver_id uuid,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  direction text,
  other_user_id uuid,
  other_user_name text,
  other_user_username text,
  other_user_avatar_url text,
  other_user_bio text,
  other_user_phone text,
  other_user_last_seen_at timestamptz,
  other_user_is_online boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    f.id,
    f.sender_id,
    f.receiver_id,
    f.status,
    f.created_at,
    f.updated_at,
    case when f.sender_id = auth.uid() then 'sent' else 'received' end as direction,
    p.id as other_user_id,
    p.display_name as other_user_name,
    p.username as other_user_username,
    p.avatar_url as other_user_avatar_url,
    p.bio as other_user_bio,
    case when p.show_phone_number or f.status = 'accepted' then p.phone else null end as other_user_phone,
    p.last_seen_at as other_user_last_seen_at,
    (p.last_seen_at >= now() - interval '2 minutes') as other_user_is_online
  from public.friend_requests f
  join public.profiles p
    on p.id = case when f.sender_id = auth.uid() then f.receiver_id else f.sender_id end
  where f.sender_id = auth.uid() or f.receiver_id = auth.uid()
  order by f.updated_at desc;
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
  is_friend boolean;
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

  p_a := least(caller_id, p_target_user_id);
  p_b := greatest(caller_id, p_target_user_id);

  select id into conv_id
  from public.conversations
  where participant_a = p_a and participant_b = p_b;

  if conv_id is not null then
    return conv_id;
  end if;

  select exists (
    select 1 from public.friend_requests f
    where least(f.sender_id, f.receiver_id) = p_a
      and greatest(f.sender_id, f.receiver_id) = p_b
      and f.status = 'accepted'
  ) into is_friend;

  insert into public.conversations (participant_a, participant_b, status, initiated_by)
  values (p_a, p_b, case when is_friend then 'accepted' else 'pending' end, caller_id)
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
    case
      when p.show_phone_number or c.status = 'accepted' then p.phone
      else ''
    end as other_user_phone,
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
-- 13. Storage Buckets & Policies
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
-- 14. Realtime Publication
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

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
  ) then
    alter publication supabase_realtime add table public.friend_requests;
  end if;
end $$;
