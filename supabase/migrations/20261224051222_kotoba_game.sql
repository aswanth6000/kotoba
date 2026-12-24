create table if not exists public.guess_words (
  word text primary key check (word ~ '^[a-z]+$'),
  length smallint not null check (length = char_length(word)),
  source_ids text[] not null default '{}'
);

create table if not exists public.answer_pool (
  source_order integer primary key check (source_order >= 0),
  word text not null unique check (word ~ '^[a-z]{5}$')
);

create table if not exists public.daily_schedule (
  cycle_day smallint primary key check (cycle_day between 0 and 2308),
  source_order integer not null unique references public.answer_pool(source_order)
);

create table if not exists public.daily_sessions (
  session_id uuid not null,
  puzzle_date date not null,
  guesses jsonb not null default '[]'::jsonb check (jsonb_typeof(guesses) = 'array'),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'won', 'lost')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (session_id, puzzle_date)
);

alter table public.guess_words enable row level security;
alter table public.answer_pool enable row level security;
alter table public.daily_schedule enable row level security;
alter table public.daily_sessions enable row level security;

revoke all on table public.guess_words from public, anon, authenticated;
revoke all on table public.answer_pool from public, anon, authenticated;
revoke all on table public.daily_schedule from public, anon, authenticated;
revoke all on table public.daily_sessions from public, anon, authenticated;

grant select, insert, update, delete on table public.guess_words to service_role;
grant select, insert, update, delete on table public.answer_pool to service_role;
grant select, insert, update, delete on table public.daily_schedule to service_role;
grant select, insert, update, delete on table public.daily_sessions to service_role;

create or replace function public.submit_daily_guess(
  p_session_id uuid,
  p_puzzle_date date,
  p_guess text,
  p_answer text
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_game public.daily_sessions%rowtype;
  v_guess text := lower(trim(p_guess));
  v_marks text[] := array['absent', 'absent', 'absent', 'absent', 'absent'];
  v_used boolean[] := array[false, false, false, false, false];
  v_guesses jsonb;
  v_attempt jsonb;
  v_status text;
  v_i integer;
  v_j integer;
begin
  if v_guess !~ '^[a-z]{5}$' then
    return jsonb_build_object('accepted', false, 'code', 'invalid-length');
  end if;

  if p_answer !~ '^[a-z]{5}$' then
    raise exception 'Invalid daily answer';
  end if;

  if not exists (select 1 from public.guess_words where word = v_guess and length = 5) then
    return jsonb_build_object('accepted', false, 'code', 'invalid-word');
  end if;

  insert into public.daily_sessions (session_id, puzzle_date)
  values (p_session_id, p_puzzle_date)
  on conflict (session_id, puzzle_date) do nothing;

  select * into v_game
  from public.daily_sessions
  where session_id = p_session_id and puzzle_date = p_puzzle_date
  for update;

  if v_game.status <> 'in_progress' then
    return jsonb_build_object(
      'accepted', false,
      'code', 'game-ended',
      'status', v_game.status,
      'guesses', v_game.guesses,
      'answer', p_answer
    );
  end if;

  if jsonb_array_length(v_game.guesses) >= 6 then
    return jsonb_build_object(
      'accepted', false,
      'code', 'game-ended',
      'status', 'lost',
      'guesses', v_game.guesses,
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
  v_guesses := v_game.guesses || jsonb_build_array(v_attempt);

  if v_guess = p_answer then
    v_status := 'won';
  elsif jsonb_array_length(v_guesses) = 6 then
    v_status := 'lost';
  else
    v_status := 'in_progress';
  end if;

  update public.daily_sessions
  set guesses = v_guesses, status = v_status, updated_at = now()
  where session_id = p_session_id and puzzle_date = p_puzzle_date;

  return jsonb_build_object(
    'accepted', true,
    'status', v_status,
    'guesses', v_guesses,
    'answer', case when v_status in ('won', 'lost') then p_answer else null end
  );
end;
$$;

revoke all on function public.submit_daily_guess(uuid, date, text, text) from public, anon, authenticated;
grant execute on function public.submit_daily_guess(uuid, date, text, text) to service_role;
