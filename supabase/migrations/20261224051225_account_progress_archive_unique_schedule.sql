-- Distinguish archive replays from the shared daily puzzle while preserving
-- existing anonymous game rows.
alter table public.daily_sessions
  add column if not exists mode text not null default 'daily'
  check (mode in ('daily', 'archive'));

alter table public.daily_sessions drop constraint if exists daily_sessions_pkey;
alter table public.daily_sessions
  add constraint daily_sessions_pkey primary key (session_id, puzzle_date, mode);

-- Authenticated progress belongs to the account and syncs across devices.
create table if not exists public.account_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  puzzle_date date not null,
  mode text not null check (mode in ('daily', 'archive')),
  guesses jsonb not null default '[]'::jsonb check (jsonb_typeof(guesses) = 'array'),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'won', 'lost')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, puzzle_date, mode)
);

alter table public.account_progress enable row level security;
revoke all on table public.account_progress from public, anon, authenticated;
grant select, insert, update, delete on table public.account_progress to service_role;

-- The edge function verifies the user's access token before calling this RPC.
-- Only service_role can call it, so the supplied user id is never client-trusted.
create or replace function public.submit_game_guess(
  p_session_id uuid,
  p_user_id uuid,
  p_puzzle_date date,
  p_mode text,
  p_guess text,
  p_answer text
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_guess text := lower(trim(p_guess));
  v_marks text[] := array['absent', 'absent', 'absent', 'absent', 'absent'];
  v_used boolean[] := array[false, false, false, false, false];
  v_guesses jsonb;
  v_attempt jsonb;
  v_status text;
  v_i integer;
  v_j integer;
begin
  if p_mode not in ('daily', 'archive') then
    raise exception 'Invalid game mode';
  end if;

  if v_guess !~ '^[a-z]{5}$' then
    return jsonb_build_object('accepted', false, 'code', 'invalid-length');
  end if;

  if p_answer !~ '^[a-z]{5}$' then
    raise exception 'Invalid puzzle answer';
  end if;

  if not exists (
    select 1 from public.guess_words where word = v_guess and length = 5
  ) then
    return jsonb_build_object('accepted', false, 'code', 'invalid-word');
  end if;

  if p_user_id is null then
    insert into public.daily_sessions (session_id, puzzle_date, mode)
    values (p_session_id, p_puzzle_date, p_mode)
    on conflict (session_id, puzzle_date, mode) do nothing;

    select guesses, status into v_guesses, v_status
    from public.daily_sessions
    where session_id = p_session_id
      and puzzle_date = p_puzzle_date
      and mode = p_mode
    for update;
  else
    insert into public.account_progress (user_id, puzzle_date, mode)
    values (p_user_id, p_puzzle_date, p_mode)
    on conflict (user_id, puzzle_date, mode) do nothing;

    select guesses, status into v_guesses, v_status
    from public.account_progress
    where user_id = p_user_id
      and puzzle_date = p_puzzle_date
      and mode = p_mode
    for update;
  end if;

  if v_status <> 'in_progress' or jsonb_array_length(v_guesses) >= 6 then
    return jsonb_build_object(
      'accepted', false,
      'code', 'game-ended',
      'status', v_status,
      'guesses', v_guesses,
      'answer', p_answer
    );
  end if;

  for v_i in 1..5 loop
    if substr(v_guess, v_i, 1) = substr(p_answer, v_i, 1) then
      v_marks[v_i] := 'correct';
      v_used[v_i] := true;
    end if;
  end loop;

  for v_i in 1..5 loop
    if v_marks[v_i] <> 'correct' then
      for v_j in 1..5 loop
        if not v_used[v_j] and substr(v_guess, v_i, 1) = substr(p_answer, v_j, 1) then
          v_marks[v_i] := 'present';
          v_used[v_j] := true;
          exit;
        end if;
      end loop;
    end if;
  end loop;

  v_attempt := jsonb_build_object('word', v_guess, 'marks', to_jsonb(v_marks));
  v_guesses := v_guesses || jsonb_build_array(v_attempt);

  if v_guess = p_answer then
    v_status := 'won';
  elsif jsonb_array_length(v_guesses) = 6 then
    v_status := 'lost';
  else
    v_status := 'in_progress';
  end if;

  if p_user_id is null then
    update public.daily_sessions
    set guesses = v_guesses, status = v_status, updated_at = now()
    where session_id = p_session_id
      and puzzle_date = p_puzzle_date
      and mode = p_mode;
  else
    update public.account_progress
    set guesses = v_guesses, status = v_status, updated_at = now()
    where user_id = p_user_id
      and puzzle_date = p_puzzle_date
      and mode = p_mode;
  end if;

  return jsonb_build_object(
    'accepted', true,
    'status', v_status,
    'guesses', v_guesses,
    'answer', case when v_status in ('won', 'lost') then p_answer else null end
  );
end;
$$;

revoke all on function public.submit_game_guess(uuid, uuid, date, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_game_guess(uuid, uuid, date, text, text, text)
  to service_role;

-- Keep the original RPC safe for any already deployed function version.
create or replace function public.submit_daily_guess(
  p_session_id uuid,
  p_puzzle_date date,
  p_guess text,
  p_answer text
)
returns jsonb
language sql
set search_path = public
as $$
  select public.submit_game_guess(
    p_session_id,
    null::uuid,
    p_puzzle_date,
    'daily',
    p_guess,
    p_answer
  );
$$;

revoke all on function public.submit_daily_guess(uuid, date, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_daily_guess(uuid, date, text, text)
  to service_role;
