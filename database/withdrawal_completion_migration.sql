-- Migration: 6 completed games before payout (configurable in app source).
-- Preserves existing users, sessions, photos, wallet, claims and payouts.
begin;

drop function if exists public.rpc_finish_game(uuid, uuid);
create or replace function public.rpc_finish_game(p_user uuid, p_session uuid)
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

revoke all on function public.rpc_finish_game(uuid,uuid) from public,anon,authenticated;
grant execute on function public.rpc_finish_game(uuid,uuid) to service_role;

drop function if exists public.rpc_request_payout(uuid,bigint,text,text,text);
drop function if exists public.rpc_request_payout(uuid,bigint,text,text,text,integer);
create or replace function public.rpc_request_payout(
  p_user uuid,
  p_amount bigint,
  p_bank text,
  p_number text,
  p_holder text,
  p_required_plays integer
)
returns uuid language plpgsql security definer set search_path=public as $$
declare
  v_id uuid;
  v_balance bigint;
  v_budget bigint;
  v_completed integer;
  v_paid numeric;
  v_pending numeric;
begin
  if p_amount is null or p_amount<=0
     or p_bank is null or btrim(p_bank)=''
     or p_number is null or btrim(p_number)=''
     or p_holder is null or btrim(p_holder)='' then
    raise exception 'Thông tin rút tiền không hợp lệ';
  end if;

  select coin_balance,budget_limit
    into v_balance,v_budget
    from users
    where id=p_user
    for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  if v_budget is null then raise exception 'Ngân sách rút tiền chưa được cấu hình'; end if;

  if p_required_plays is not null and p_required_plays>0 then
    select count(*)
      into v_completed
      from game_sessions
      where user_id=p_user
        and status in ('won','rerolled','claimed');
    if v_completed<p_required_plays then
      raise exception 'Bạn cần hoàn thành ít nhất % lượt chơi để rút tiền', p_required_plays;
    end if;
  end if;

  if p_amount>v_balance then raise exception 'Số dư không đủ'; end if;

  select
    coalesce(sum(amount) filter (where status='paid'),0),
    coalesce(sum(amount) filter (where status='pending'),0)
    into v_paid,v_pending
    from payout_requests
    where user_id=p_user;

  if v_paid+v_pending+p_amount>v_budget then
    raise exception 'Số tiền vượt ngân sách rút tiền còn được phép';
  end if;

  insert into payout_requests(user_id,amount,bank_name,account_number,account_holder)
  values(p_user,p_amount,p_bank,p_number,p_holder)
  returning id into v_id;

  update users set coin_balance=coin_balance-p_amount where id=p_user;
  insert into wallet_ledger(user_id,delta,source_type,reference_id)
  values(p_user,-p_amount,'payout',v_id);
  return v_id;
end $$;

revoke all on function public.rpc_request_payout(uuid,bigint,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.rpc_request_payout(uuid,bigint,text,text,text,integer) to service_role;

commit;
