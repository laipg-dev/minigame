-- Apply to an existing MiniGame database. This migration preserves all user,
-- session, photo, wallet, and claim data.
begin;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.game_sessions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.game_sessions drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.game_sessions
  add constraint game_sessions_status_check
  check (status in ('ready','playing','won','rerolled','claimed'));
alter table public.game_sessions add column if not exists target_index integer;
update public.game_sessions set target_index=floor(random()*3)::integer where target_index is null;
alter table public.game_sessions alter column target_index set default floor(random()*3)::integer;
alter table public.game_sessions alter column target_index set not null;
alter table public.game_sessions drop constraint if exists game_sessions_target_index_check;
alter table public.game_sessions
  add constraint game_sessions_target_index_check check (target_index between 0 and 2);

drop index if exists public.one_open_session_per_user;
create unique index one_open_session_per_user on public.game_sessions(user_id)
  where status in ('ready','playing','won');

create or replace function public.rpc_start_game(p_user uuid, p_game text)
returns uuid language plpgsql security definer set search_path=public,extensions as $$
declare v_id uuid; v_budget bigint; v_claimed boolean;
begin
  if p_game is null or p_game not in ('spaceship','pots') then raise exception 'Game không hợp lệ'; end if;
  select budget_limit into v_budget from users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  select exists(select 1 from reward_claims where user_id=p_user)
      or exists(select 1 from game_sessions where user_id=p_user and status='claimed')
      or exists(select 1 from game_action_logs where user_id=p_user and action_type='REWARD_CLAIMED')
    into v_claimed;
  select id into v_id from game_sessions where user_id=p_user and status='ready' for update;
  if found then
    update game_sessions set game_type=p_game,status='playing' where id=v_id;
  else
    if v_claimed then raise exception 'Bạn cần chụp ảnh và xác nhận chơi lại trước khi bắt đầu lượt mới.'; end if;
    if exists(select 1 from game_sessions where user_id=p_user and status in ('playing','won')) then
      raise exception 'Bạn đang có lượt chơi chưa hoàn tất';
    end if;
    insert into game_sessions(user_id,game_type,status,reward_amount) values(p_user,p_game,'playing',
      case when v_budget=0 then 0 else floor(random()*least(v_budget,500000)+1)::bigint end) returning id into v_id;
  end if;
  insert into game_action_logs(user_id,session_id,action_type) values(p_user,v_id,'GAME_STARTED');
  return v_id;
end $$;

drop function if exists public.rpc_win_game(uuid, uuid, integer);
create function public.rpc_win_game(p_user uuid,p_session uuid,p_choice integer)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_target integer; v_game text; v_wins bigint; v_losses bigint; v_round integer; v_choice integer;
begin
  perform 1 from users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  select target_index,game_type into v_target,v_game from game_sessions
    where id=p_session and user_id=p_user and status='playing' for update;
  if not found then raise exception 'Phiên chơi không hợp lệ'; end if;
  if v_game='pots' then
    if p_choice is null then return false; end if;
    v_round := p_choice / 10;
    v_choice := p_choice % 10;
    if v_round not between 1 and 3 or v_choice not between 0 and 2 then return false; end if;
    select count(*) filter (where action_type='POT_ROUND_WON'),
           count(*) filter (where action_type='POT_ROUND_LOST')
      into v_wins,v_losses from game_action_logs where session_id=p_session;
    if v_round<>v_wins+v_losses+1 then return false; end if;
    if v_choice=v_target then
      insert into game_action_logs(user_id,session_id,action_type,details)
        values(p_user,p_session,'POT_ROUND_WON',jsonb_build_object('round',v_round));
      if v_wins+1>=2 then
        update game_sessions set status='won' where id=p_session and user_id=p_user and status='playing';
        insert into game_action_logs(user_id,session_id,action_type) values(p_user,p_session,'GAME_WON');
      elsif v_round=3 then
        update game_sessions set status='rerolled' where id=p_session and user_id=p_user and status='playing';
        insert into game_action_logs(user_id,session_id,action_type) values(p_user,p_session,'GAME_LOST');
      end if;
      return true;
    end if;
    insert into game_action_logs(user_id,session_id,action_type,details)
      values(p_user,p_session,'POT_ROUND_LOST',jsonb_build_object('round',v_round));
    if v_round=3 then
      update game_sessions set status='rerolled' where id=p_session and user_id=p_user and status='playing';
      insert into game_action_logs(user_id,session_id,action_type) values(p_user,p_session,'GAME_LOST');
    end if;
    return false;
  elsif v_game='spaceship' then
    if p_choice is distinct from -1 then return false; end if;
  else
    return false;
  end if;
  update game_sessions set status='won' where id=p_session and user_id=p_user and status='playing';
  insert into game_action_logs(user_id,session_id,action_type) values(p_user,p_session,'GAME_WON');
  return true;
end $$;

drop function if exists public.rpc_finish_game(uuid, uuid);
create or replace function public.rpc_finish_game(p_user uuid,p_session uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform 1 from users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  update game_sessions set status='rerolled'
    where id=p_session and user_id=p_user and status='playing';
  if not found then raise exception 'Phiên chơi không hợp lệ'; end if;
  insert into game_action_logs(user_id,session_id,action_type)
    values(p_user,p_session,'GAME_LOST');
end $$;

drop function if exists public.rpc_reroll(uuid, uuid, text);
create function public.rpc_reroll(p_user uuid, p_session uuid, p_path text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_budget bigint; v_credits integer; v_game text; v_new_session uuid; v_claimed boolean;
begin
  if p_path is null or btrim(p_path)='' then raise exception 'Đường dẫn ảnh không hợp lệ'; end if;
  select budget_limit,replay_credits into v_budget,v_credits from users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  select game_type into v_game from game_sessions
    where id=p_session and user_id=p_user and status in ('won','rerolled') for update;
  if not found then raise exception 'Phiên chơi không hợp lệ hoặc đã kết thúc'; end if;
  if exists(select 1 from ad_photos where session_id=p_session and user_id=p_user)
    then raise exception 'Phiên chơi này đã được xác nhận chụp ảnh.'; end if;
  select exists(select 1 from reward_claims where user_id=p_user)
      or exists(select 1 from game_sessions where user_id=p_user and status='claimed')
      or exists(select 1 from game_action_logs where user_id=p_user and action_type='REWARD_CLAIMED')
    into v_claimed;
  if v_claimed then
    if v_credits<=0 then raise exception 'Bạn đã hết lượt chơi lại.'; end if;
    update users set replay_credits=replay_credits-1 where id=p_user and replay_credits>0;
    if not found then raise exception 'Bạn đã hết lượt chơi lại.'; end if;
  end if;
  update game_sessions set status='rerolled',reroll_index=reroll_index+1
    where id=p_session and user_id=p_user;
  insert into ad_photos(user_id,session_id,storage_path) values(p_user,p_session,p_path);
  insert into game_sessions(user_id,game_type,status,reward_amount) values(p_user,v_game,'ready',
    case when v_budget=0 then 0 else floor(random()*least(v_budget,500000)+1)::bigint end)
    returning id into v_new_session;
  insert into game_action_logs(user_id,session_id,action_type) values(p_user,p_session,'REROLL_PHOTO_SAVED');
  return v_new_session;
end $$;

create or replace function public.rpc_claim_reward(p_user uuid,p_session uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_amount bigint;
begin
  perform 1 from users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  select reward_amount into v_amount from game_sessions
    where id=p_session and user_id=p_user and status='won' for update;
  if not found then raise exception 'Phiên chơi không thể nhận thưởng'; end if;
  update game_sessions set status='claimed' where id=p_session and user_id=p_user and status='won';
  if not found then raise exception 'Phiên chơi không thể nhận thưởng'; end if;
  update users set coin_balance=coin_balance+v_amount where id=p_user;
  insert into reward_claims(user_id,session_id,amount) values(p_user,p_session,v_amount);
  insert into wallet_ledger(user_id,delta,source_type,reference_id) values(p_user,v_amount,'reward',p_session);
  insert into game_action_logs(user_id,session_id,action_type) values(p_user,p_session,'REWARD_CLAIMED');
end $$;

revoke all on function public.rpc_reroll(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.rpc_reroll(uuid,uuid,text) to service_role;
revoke all on function public.rpc_win_game(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.rpc_win_game(uuid,uuid,integer) to service_role;
commit;
