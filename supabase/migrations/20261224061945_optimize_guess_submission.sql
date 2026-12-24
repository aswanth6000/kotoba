-- Resolve the private answer and submit the guess in one database round trip.
-- This wrapper runs with the caller's privileges and is only executable by
-- the trusted Edge Function's service_role client.
create or replace function public.submit_game_guess_scheduled(
  p_session_id uuid,
  p_user_id uuid,
  p_puzzle_date date,
  p_mode text,
  p_guess text,
  p_cycle_day integer
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_answer text;
begin
  select answer_pool.word
    into v_answer
  from daily_schedule
  join answer_pool using (source_order)
  where daily_schedule.cycle_day = p_cycle_day;

  if v_answer is null then
    raise exception 'The scheduled answer is unavailable';
  end if;

  return public.submit_game_guess(
    p_session_id,
    p_user_id,
    p_puzzle_date,
    p_mode,
    p_guess,
    v_answer
  );
end;
$$;

revoke all on function public.submit_game_guess_scheduled(uuid, uuid, date, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.submit_game_guess_scheduled(uuid, uuid, date, text, text, integer)
  to service_role;
