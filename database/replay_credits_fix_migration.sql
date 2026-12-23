-- Replay credit fix:
-- 1) Only a successfully completed reward claim switches an account to limited replay mode.
-- 2) A replay photo consumes exactly one credit, atomically, for claimed accounts.
-- 3) Unclaimed accounts may replay without credits and without a credit deduction.
-- Existing account, wallet, session, photo, and claim data are not changed.

begin;

-- Preflight: fail without changing data if this is not the expected schema.
do $$
declare
  missing text;
begin
  select table_name
  into missing
  from (values
    ('users'),
    ('game_sessions'),
    ('reward_claims'),
    ('ad_photos'),
    ('game_action_logs')
  ) required(table_name)
  where to_regclass('public.' || table_name) is null
  limit 1;

  if missing is not null then
    raise exception 'Thiếu bảng bắt buộc public.%', missing;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'users'
      and column_name in ('id', 'budget_limit')
    group by table_name
    having count(*) = 2
  ) then
    raise exception 'Schema public.users không khớp';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'game_sessions'
      and column_name in ('id', 'user_id', 'game_type', 'status', 'reward_amount', 'reroll_index')
    group by table_name
    having count(*) = 6
  ) then
    raise exception 'Schema public.game_sessions không khớp';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'reward_claims'
      and column_name = 'user_id'
  ) then
    raise exception 'Schema public.reward_claims không khớp';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'game_action_logs'
      and column_name in ('user_id', 'action_type')
    group by table_name
    having count(*) = 2
  ) then
    raise exception 'Schema public.game_action_logs không khớp';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ad_photos'
      and column_name in ('user_id', 'session_id', 'storage_path')
    group by table_name
    having count(*) = 3
  ) then
    raise exception 'Schema public.ad_photos không khớp';
  end if;
end;
$$;

alter table public.users
  add column if not exists replay_credits integer not null default 0;

update public.users
set replay_credits = 0
where replay_credits is null;

alter table public.users
  alter column replay_credits set default 0,
  alter column replay_credits set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.users'::regclass
      and conname = 'users_replay_credits_nonnegative'
  ) then
    alter table public.users
      add constraint users_replay_credits_nonnegative
      check (replay_credits >= 0);
  end if;
end;
$$;

create or replace function public.rpc_start_game(
  p_user uuid,
  p_game text
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
  v_budget bigint;
  v_claimed boolean;
begin
  if p_game is null or p_game not in ('spaceship', 'pots') then
    raise exception 'Game không hợp lệ';
  end if;

  select budget_limit
  into v_budget
  from public.users
  where id = p_user
  for update;

  if not found then
    raise exception 'Tài khoản không hợp lệ';
  end if;

  select exists (
    select 1
    from public.reward_claims
    where user_id = p_user
  )
  or exists (
    select 1
    from public.game_sessions
    where user_id = p_user
      and status = 'claimed'
  )
  or exists (
    select 1
    from public.game_action_logs
    where user_id = p_user
      and action_type = 'REWARD_CLAIMED'
  )
  into v_claimed;

  select id
  into v_id
  from public.game_sessions
  where user_id = p_user
    and status = 'ready'
  for update;

  if found then
    update public.game_sessions
    set game_type = p_game,
        status = 'playing'
    where id = v_id;
  else
    if v_claimed then
      raise exception 'Bạn cần chụp ảnh và xác nhận chơi lại trước khi bắt đầu lượt mới.';
    end if;

    if exists (
      select 1
      from public.game_sessions
      where user_id = p_user
        and status in ('playing', 'won')
    ) then
      raise exception 'Bạn đang có lượt chơi chưa hoàn tất';
    end if;

    insert into public.game_sessions (
      user_id,
      game_type,
      status,
      reward_amount
    )
    values (
      p_user,
      p_game,
      'playing',
      case
        when v_budget = 0 then 0
        else floor(random() * least(v_budget, 500000) + 1)::bigint
      end
    )
    returning id into v_id;
  end if;

  insert into public.game_action_logs (
    user_id,
    session_id,
    action_type
  )
  values (
    p_user,
    v_id,
    'GAME_STARTED'
  );

  return v_id;
end;
$$;

drop function if exists public.rpc_reroll(uuid, uuid, text);

create function public.rpc_reroll(
  p_user uuid,
  p_session uuid,
  p_path text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_budget bigint;
  v_replay_credits integer;
  v_game text;
  v_new_session uuid;
  v_claimed boolean;
begin
  if p_path is null or btrim(p_path) = '' then
    raise exception 'Đường dẫn ảnh không hợp lệ';
  end if;

  select budget_limit, replay_credits
  into v_budget, v_replay_credits
  from public.users
  where id = p_user
  for update;

  if not found then
    raise exception 'Tài khoản không hợp lệ';
  end if;

  select game_type
  into v_game
  from public.game_sessions
  where id = p_session
    and user_id = p_user
    and status in ('won', 'rerolled')
  for update;

  if not found then
    raise exception 'Phiên chơi không hợp lệ hoặc đã kết thúc';
  end if;

  if exists (
    select 1
    from public.ad_photos
    where session_id = p_session
      and user_id = p_user
  ) then
    raise exception 'Phiên chơi này đã được xác nhận chụp ảnh.';
  end if;

  select exists (
    select 1
    from public.reward_claims
    where user_id = p_user
  )
  or exists (
    select 1
    from public.game_sessions
    where user_id = p_user
      and status = 'claimed'
  )
  or exists (
    select 1
    from public.game_action_logs
    where user_id = p_user
      and action_type = 'REWARD_CLAIMED'
  )
  into v_claimed;

  if v_claimed then
    if v_replay_credits <= 0 then
      raise exception 'Bạn đã hết lượt chơi lại.';
    end if;

    update public.users
    set replay_credits = replay_credits - 1
    where id = p_user
      and replay_credits > 0;

    if not found then
      raise exception 'Bạn đã hết lượt chơi lại.';
    end if;
  end if;

  update public.game_sessions
  set status = 'rerolled',
      reroll_index = reroll_index + 1
  where id = p_session
    and user_id = p_user
    and status in ('won', 'rerolled');

  insert into public.ad_photos (
    user_id,
    session_id,
    storage_path
  )
  values (
    p_user,
    p_session,
    p_path
  );

  insert into public.game_sessions (
    user_id,
    game_type,
    status,
    reward_amount
  )
  values (
    p_user,
    v_game,
    'ready',
    case
      when v_budget = 0 then 0
      else floor(random() * least(v_budget, 500000) + 1)::bigint
    end
  )
  returning id into v_new_session;

  insert into public.game_action_logs (
    user_id,
    session_id,
    action_type
  )
  values (
    p_user,
    p_session,
    'REROLL_PHOTO_SAVED'
  );

  return v_new_session;
end;
$$;

revoke all on function public.rpc_start_game(uuid, text)
from public, anon, authenticated;
grant execute on function public.rpc_start_game(uuid, text)
to service_role;

revoke all on function public.rpc_reroll(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.rpc_reroll(uuid, uuid, text)
to service_role;

commit;
