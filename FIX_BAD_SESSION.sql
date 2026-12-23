-- Cho phép chụp ảnh đổi thẻ nhiều lần trong cùng một phiên (theo số lượt còn lại).
-- Chỉ thay nội dung RPC 3 tham số; không xóa dữ liệu, bảng hay tài khoản.
create or replace function public.rpc_reroll(p_user uuid, p_session uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_left integer;
  v_status text;
begin
  select max_rerolls - reroll_count_used
    into v_left
    from public.users
   where id = p_user
     and has_claimed_reward = false
   for update;

  if not found then
    raise exception 'BAD_USER';
  end if;
  if v_left <= 0 then
    raise exception 'Đã hết lượt đổi';
  end if;

  select status
    into v_status
    from public.game_sessions
   where id = p_session
     and user_id = p_user
   for update;

  if not found or v_status not in ('won', 'rerolled') then
    raise exception 'BAD_SESSION';
  end if;

  update public.game_sessions
     set status = 'rerolled', reroll_index = reroll_index + 1
   where id = p_session and user_id = p_user;

  insert into public.ad_photos(user_id, session_id, storage_path)
  values (p_user, p_session, p_path);

  update public.users
     set reroll_count_used = reroll_count_used + 1
   where id = p_user;

  insert into public.game_action_logs(user_id, session_id, action_type)
  values (p_user, p_session, 'REROLL_PHOTO_SAVED');
end;
$$;
