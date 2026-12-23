-- Integrates the six-play reward into the existing reward-claim flow.
-- No tables or columns are added or changed.
begin;

-- Remove the former standalone reward endpoint so the milestone cannot be
-- claimed separately from the normal reward for a winning session.
drop function if exists public.rpc_claim_special_reward(uuid,integer,boolean);

create or replace function public.rpc_claim_reward(p_user uuid,p_session uuid)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare
  v_amount bigint;
  v_completed bigint;
  v_milestone boolean := false;
begin
  perform 1 from public.users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;

  select reward_amount into v_amount
    from public.game_sessions
    where id=p_session and user_id=p_user and status='won'
    for update;
  if not found then raise exception 'Phiên chơi không thể nhận thưởng'; end if;

  select count(*) into v_completed
    from public.game_sessions
    where user_id=p_user and status in ('won','rerolled','claimed');

  if v_completed>=6 and not exists(
    select 1 from public.game_action_logs
    where user_id=p_user and action_type='SPECIAL_REWARD_CLAIMED'
  ) then
    v_amount := 500000;
    v_milestone := true;
  end if;

  update public.game_sessions
    set status='claimed',reward_amount=v_amount
    where id=p_session and user_id=p_user and status='won';
  if not found then raise exception 'Phiên chơi không thể nhận thưởng'; end if;

  update public.users set coin_balance=coin_balance+v_amount where id=p_user;
  insert into public.reward_claims(user_id,session_id,amount)
    values(p_user,p_session,v_amount);
  insert into public.wallet_ledger(user_id,delta,source_type,reference_id)
    values(p_user,v_amount,'reward',p_session);
  insert into public.game_action_logs(user_id,session_id,action_type)
    values(p_user,p_session,'REWARD_CLAIMED');

  if v_milestone then
    insert into public.game_action_logs(user_id,session_id,action_type,details)
      values(
        p_user,
        p_session,
        'SPECIAL_REWARD_CLAIMED',
        jsonb_build_object('amount',v_amount)
      );
  end if;
end;
$$;

revoke all on function public.rpc_claim_reward(uuid,uuid) from public,anon,authenticated;
grant execute on function public.rpc_claim_reward(uuid,uuid) to service_role;

commit;
