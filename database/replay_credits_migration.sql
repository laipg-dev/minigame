
-- Add account-scoped replay credits.
-- Existing account, wallet, game, photo and claim records are preserved.
-- New replay allowance starts at zero.

begin;

-- 1. Add replay credits to users
alter table public.users
  add column if not exists replay_credits integer not null default 0;

update public.users
set replay_credits = 0
where replay_credits is null;

alter table public.users
  alter column replay_credits set default 0,
  alter column replay_credits set not null;

comment on column public.users.replay_credits is
  'Remaining account replay uses; separate from completed game sessions.';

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


-- 2. Start game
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
    select exists (
      select 1 from public.reward_claims where user_id = p_user
    )
    or exists (
      select 1 from public.game_sessions where user_id = p_user and status = 'claimed'
    )
    or exists (
      select 1 from public.game_action_logs
      where user_id = p_user and action_type = 'REWARD_CLAIMED'
    )
    into v_claimed;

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


-- 3. Fix old rpc_reroll return type if it was previously RETURNS void
do $$
declare
  v_return_type oid;
begin
  select p.prorettype
  into v_return_type
  from pg_proc p
  where p.oid = to_regprocedure(
    'public.rpc_reroll(uuid,uuid,text)'
  );

  if v_return_type is not null
     and v_return_type <> 'uuid'::regtype::oid then
    execute 'drop function public.rpc_reroll(uuid, uuid, text)';
  end if;
end;
$$;


-- 4. Reroll and save photo
create or replace function public.rpc_reroll(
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
    select 1 from public.reward_claims where user_id = p_user
  )
  or exists (
    select 1 from public.game_sessions where user_id = p_user and status = 'claimed'
  )
  or exists (
    select 1 from public.game_action_logs
    where user_id = p_user and action_type = 'REWARD_CLAIMED'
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
    and user_id = p_user;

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


-- 5. Admin sets remaining replay credits for an account
create or replace function public.rpc_admin_set_replay_credits(
  p_admin uuid,
  p_user uuid,
  p_remaining integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_remaining is null or p_remaining < 0 then
    raise exception 'Số lượt chơi lại không hợp lệ';
  end if;

  if not exists (
    select 1
    from public.users
    where id = p_admin
      and role = 'admin'
  ) then
    raise exception 'Không có quyền admin';
  end if;

  update public.users
  set replay_credits = p_remaining
  where id = p_user;

  if not found then
    raise exception 'Không tìm thấy tài khoản';
  end if;

  insert into public.game_action_logs (
    user_id,
    action_type,
    details
  )
  values (
    p_user,
    'ADMIN_REPLAY_CREDITS_SET',
    jsonb_build_object(
      'admin', p_admin,
      'remaining', p_remaining
    )
  );
end;
$$;


-- 6. Restrict RPC access to service_role
revoke all on function public.rpc_start_game(uuid, text)
from public, anon, authenticated;

grant execute on function public.rpc_start_game(uuid, text)
to service_role;

revoke all on function public.rpc_reroll(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function public.rpc_reroll(uuid, uuid, text)
to service_role;

revoke all on function public.rpc_admin_set_replay_credits(uuid, uuid, integer)
from public, anon, authenticated;

grant execute on function public.rpc_admin_set_replay_credits(uuid, uuid, integer)
to service_role;

commit;
