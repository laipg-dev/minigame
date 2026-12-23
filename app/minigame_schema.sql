-- MiniGame: PostgreSQL/Supabase schema using app-managed username + bcrypt passwords.
-- Run in a NEW/clean project database. This does not use Supabase Auth.
create extension if not exists pgcrypto with schema extensions;

-- Drop only application objects. Review before running on a database with data you need.
drop table if exists public.game_action_logs cascade;
drop table if exists public.wallet_ledger cascade;
drop table if exists public.reward_claims cascade;
drop table if exists public.ad_photos cascade;
drop table if exists public.payout_requests cascade;
drop table if exists public.game_sessions cascade;
drop table if exists public.users cascade;

create table public.users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username = lower(username) and username ~ '^[a-z0-9_]{3,32}$'),
  password_hash text not null,
  role text not null default 'user' check (role in ('user','admin')),
  coin_balance bigint not null default 0 check (coin_balance >= 0),
  budget_limit bigint not null default 500000 check (budget_limit >= 0),
  has_claimed_reward boolean not null default false,
  reroll_count_used integer not null default 0 check (reroll_count_used >= 0),
  max_rerolls integer not null default 5 check (max_rerolls >= 0),
  replay_credits integer not null default 0
    constraint users_replay_credits_nonnegative check (replay_credits >= 0),
  created_at timestamptz not null default now()
);
create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  game_type text not null check (game_type in ('spaceship','pots')),
  status text not null check (status in ('ready','playing','won','rerolled','claimed')),
  target_index integer not null default floor(random()*3)::integer check (target_index between 0 and 2),
  reward_amount bigint not null default 0 check (reward_amount >= 0),
  reroll_index integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index one_open_session_per_user on public.game_sessions(user_id) where status in ('ready','playing','won');
create table public.ad_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  frame_key text not null default 'none',
  storage_path text not null,
  created_at timestamptz not null default now()
);
create table public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  session_id uuid not null unique references public.game_sessions(id),
  amount bigint not null,
  created_at timestamptz not null default now()
);
create table public.wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  delta bigint not null,
  source_type text not null,
  reference_id uuid,
  created_at timestamptz not null default now()
);
create table public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  amount bigint not null check (amount > 0),
  bank_name text not null,
  account_number text not null,
  account_holder text not null,
  status text not null default 'pending' check (status in ('pending','paid','rejected')),
  email_sent_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.game_action_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  session_id uuid references public.game_sessions(id),
  action_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index game_sessions_user_created_idx on public.game_sessions(user_id, created_at desc);
create index wallet_ledger_user_created_idx on public.wallet_ledger(user_id, created_at desc);
create index payout_requests_created_idx on public.payout_requests(created_at desc);

create or replace function public.rpc_start_game(p_user uuid,p_game text)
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
    if v_claimed then
      raise exception 'Bạn cần chụp ảnh và xác nhận chơi lại trước khi bắt đầu lượt mới.';
    end if;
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
create or replace function public.rpc_win_game(p_user uuid,p_session uuid,p_choice integer)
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
drop function if exists public.rpc_reroll(uuid,uuid,text);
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
    where id=p_session and user_id=p_user and status in ('won','rerolled');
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

drop function if exists public.rpc_request_payout(uuid,bigint,text,text,text);
create or replace function public.rpc_request_payout(
  p_user uuid,
  p_amount bigint,
  p_bank text,
  p_number text,
  p_holder text,
  p_required_plays integer
)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_balance bigint; v_budget bigint; v_completed integer;
begin
  if p_amount<=0 or btrim(p_bank)='' or btrim(p_number)='' or btrim(p_holder)='' then raise exception 'Thông tin rút tiền không hợp lệ'; end if;
  select coin_balance,budget_limit into v_balance,v_budget from users where id=p_user for update;
  if not found then raise exception 'Tài khoản không hợp lệ'; end if;
  if p_required_plays is not null and p_required_plays>0 then
    select count(*) into v_completed from game_sessions
      where user_id=p_user and status in ('won','rerolled','claimed');
    if v_completed<p_required_plays then raise exception 'Bạn cần hoàn thành ít nhất % lượt chơi để rút tiền',p_required_plays; end if;
  end if;
  if p_amount>v_balance then raise exception 'Số dư không đủ'; end if;
  if p_amount>v_budget then raise exception 'Số tiền vượt ngân sách rút tiền còn được phép'; end if;
  insert into payout_requests(user_id,amount,bank_name,account_number,account_holder) values(p_user,p_amount,p_bank,p_number,p_holder) returning id into v_id;
  update users set coin_balance=coin_balance-p_amount where id=p_user;
  insert into wallet_ledger(user_id,delta,source_type,reference_id) values(p_user,-p_amount,'payout',v_id);
  return v_id;
end $$;

create or replace function public.rpc_admin_adjust(p_admin uuid,p_user uuid,p_delta bigint,p_note text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from users where id=p_admin and role='admin') then raise exception 'Không có quyền admin'; end if;
  update users set coin_balance=coin_balance+p_delta where id=p_user and coin_balance+p_delta>=0;
  if not found then raise exception 'Tài khoản không tồn tại hoặc số dư không hợp lệ'; end if;
  insert into wallet_ledger(user_id,delta,source_type) values(p_user,p_delta,'admin_adjust');
  insert into game_action_logs(user_id,action_type,details) values(p_user,'ADMIN_ADJUST',jsonb_build_object('admin',p_admin,'note',p_note,'delta',p_delta));
end $$;

create or replace function public.rpc_admin_unlock(p_admin uuid,p_user uuid,p_extra integer default 0)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from users where id=p_admin and role='admin') then raise exception 'Không có quyền admin'; end if;
  update users set has_claimed_reward=false where id=p_user;
  if not found then raise exception 'Không tìm thấy tài khoản'; end if;
  insert into game_action_logs(user_id,action_type,details) values(p_user,'ADMIN_UNLOCK',jsonb_build_object('admin',p_admin,'extra',p_extra));
end $$;

create or replace function public.rpc_admin_resolve_payout(p_admin uuid,p_request uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $$
declare v payout_requests%rowtype;
begin
  if not exists(select 1 from users where id=p_admin and role='admin') then raise exception 'Không có quyền admin'; end if;
  if p_status not in ('paid','rejected') then raise exception 'Trạng thái không hợp lệ'; end if;
  select * into v from payout_requests where id=p_request and status='pending' for update;
  if not found then raise exception 'Yêu cầu không tồn tại hoặc đã xử lý'; end if;
  update payout_requests set status=p_status where id=p_request;
  if p_status='rejected' then
    update users set coin_balance=coin_balance+v.amount where id=v.user_id;
    insert into wallet_ledger(user_id,delta,source_type,reference_id) values(v.user_id,v.amount,'payout_refund',p_request);
  end if;
end $$;

-- Access is through the server's service-role client only; browser clients get no table/RPC access.
alter table users enable row level security;
alter table game_sessions enable row level security;
alter table ad_photos enable row level security;
alter table reward_claims enable row level security;
alter table wallet_ledger enable row level security;
alter table payout_requests enable row level security;
alter table game_action_logs enable row level security;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ad-photos','ad-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

-- Seed hashes are generated by the application setup script; never store plaintext passwords here.
insert into public.users(username,password_hash,role)
values
 ('user', extensions.crypt('User@123456', extensions.gen_salt('bf',12)), 'user'),
 ('admin', extensions.crypt('Admin@123456', extensions.gen_salt('bf',12)), 'admin')
on conflict(username) do update set
 password_hash=excluded.password_hash,
 role=excluded.role;

-- Password verification uses pgcrypto bcrypt hashes; plaintext is never stored.
create or replace function public.rpc_login_user(p_username text,p_password text)
returns table(id uuid,username text,role text)
language sql security definer set search_path=public,extensions as $$
  select u.id,u.username,u.role
  from public.users u
  where u.username=lower(btrim(p_username))
    and u.password_hash=extensions.crypt(p_password,u.password_hash)
  limit 1;
$$;
revoke all on function public.rpc_login_user(text,text) from public,anon,authenticated;
grant execute on function public.rpc_login_user(text,text) to service_role;
