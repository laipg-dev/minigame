'use server';
import { cookies } from 'next/headers';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { db, createSession, me } from '@/lib/server';
import { sendPayoutNotification } from '@/lib/mail';
import { WITHDRAWAL_RULES } from '@/lib/config/withdrawal';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => Math.trunc(Number(f.get(k)));
function done(path: string, error?: { message: string } | null): never {
  redirect(error ? `${path}${path.includes('?') ? '&' : '?'}e=${encodeURIComponent(error.message)}` : path);
}

export async function login(f: FormData) {
  const name = str(f, 'username').toLowerCase();
  const password = String(f.get('password') ?? '');
  if (!name || !password) done('/login', { message: 'Vui lòng nhập tài khoản và mật khẩu' });
  const { data: rows, error } = await db().rpc('rpc_login_user', { p_username: name, p_password: password });
  const user = rows?.[0];
  if (error || !user) done('/login', { message: 'Sai tài khoản hoặc mật khẩu' });
  (await cookies()).set('token', createSession(user.id), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60, path: '/',
  });
  redirect('/');
}

export async function logout() {
  (await cookies()).delete('token');
  redirect('/login');
}

export async function startGame(f: FormData) {
  const u = await me();
  const game = str(f, 'game');
  if (!['pots', 'spaceship'].includes(game)) done('/play', { message: 'Game không hợp lệ' });
  const { data: session, error } = await db().rpc('rpc_start_game', { p_user: u.id, p_game: game });
  if (error) done('/play', error);
  if (!session) done('/play', { message: 'Không tạo được phiên chơi' });
  redirect(`/game?session=${session}`);
}

export async function winGame(session: string, choice: number): Promise<{ ok: boolean; message?: string }> {
  const u = await me();
  const { data: won, error } = await db().rpc('rpc_win_game', { p_user: u.id, p_session: session, p_choice: choice });
  if (error) return { ok: false, message: error.message };
  return won ? { ok: true } : { ok: false, message: 'Chưa đúng rồi! Hãy thử lựa chọn khác.' };
}

export async function finishShipGame(session: string): Promise<{ ok: boolean; message?: string }> {
  const u = await me();
  const { error } = await db().rpc('rpc_finish_game', {
    p_user: u.id,
    p_session: session,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function playPotsRound(session: string, choice: number, round: number): Promise<{
  ok: boolean;
  correct?: boolean;
  status?: string;
  message?: string;
}> {
  if (!Number.isInteger(choice) || choice < 0 || choice > 2 || !Number.isInteger(round) || round < 1 || round > 3) {
    return { ok: false, message: 'Lượt chơi không hợp lệ.' };
  }
  const u = await me();
  const { error } = await db().rpc('rpc_win_game', {
    p_user: u.id,
    p_session: session,
    p_choice: round * 10 + choice,
  });
  if (error) return { ok: false, message: error.message };

  const { data: rounds, error: roundsError } = await db().from('game_action_logs')
    .select('action_type,details').eq('session_id', session).eq('user_id', u.id)
    .in('action_type', ['POT_ROUND_WON', 'POT_ROUND_LOST']);
  if (roundsError) return { ok: false, message: roundsError.message };
  const result = rounds?.find(entry => Number((entry.details as { round?: number }).round) === round);

  const { data: game, error: statusError } = await db().from('game_sessions')
    .select('status').eq('id', session).eq('user_id', u.id).maybeSingle();
  if (statusError) return { ok: false, message: statusError.message };
  if (!game) return { ok: false, message: 'Không tìm thấy phiên chơi.' };
  if (!result) {
    return { ok: false, message: game.status === 'playing'
      ? 'Máy chủ game Đoán Hũ chưa được cập nhật. Hãy chạy database/game_flow_migration.sql trên Supabase.'
      : 'Lượt chơi đã được xử lý hoặc không hợp lệ.' };
  }
  return { ok: true, correct: result.action_type === 'POT_ROUND_WON', status: game.status };
}

export async function reroll(session: string, image: string): Promise<{ ok: boolean; newSession?: string; message?: string }> {
  const u = await me();
  if (Number(u.replay_credits ?? 0) <= 0) {
    return { ok: false, message: 'Bạn đã hết lượt chơi lại.' };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session)) {
    return { ok: false, message: 'Phiên chơi không hợp lệ' };
  }
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match || match[1].length % 4 !== 0 || match[1].length > 14_000_000) {
    return { ok: false, message: 'Ảnh không hợp lệ' };
  }
  const bytes = Buffer.from(match[1], 'base64');
  if (!bytes.length || bytes.byteLength > 10 * 1024 * 1024) {
    return { ok: false, message: 'Ảnh vượt quá dung lượng cho phép' };
  }
  // Mỗi lần chụp dùng một key riêng để không đụng ảnh cũ trong Supabase Storage.
  const path = `${u.id}/${session}/${randomUUID()}.jpg`;
  const bucket = db().storage.from('ad-photos');
  const up = await bucket.upload(path, bytes, { contentType: 'image/jpeg' });
  if (up.error) return { ok: false, message: up.error.message };
  const { data: newSession, error } = await db().rpc('rpc_reroll', { p_user: u.id, p_session: session, p_path: path });
  if (error) {
    const { error: cleanupError } = await bucket.remove([path]);
    return { ok: false, message: cleanupError
      ? `${error.message} (Không xóa được ảnh tạm: ${cleanupError.message})`
      : error.message };
  }
  if (!newSession) {
    const { error: cleanupError } = await bucket.remove([path]);
    return { ok: false, message: cleanupError
      ? `Không tạo được phiên mới và không xóa được ảnh tạm: ${cleanupError.message}`
      : 'Không tạo được phiên chơi mới' };
  }
  return { ok: true, newSession };
}

export async function claim(f: FormData) {
  const u = await me();
  const { error } = await db().rpc('rpc_claim_reward', { p_user: u.id, p_session: str(f, 'session') });
  done(error ? `/reward?session=${encodeURIComponent(str(f, 'session'))}` : '/wallet', error);
}

export async function payout(f: FormData) {
  const u = await me();
  const amount = num(f, 'amount');
  const bank = str(f, 'bank'), number = str(f, 'number'), holder = str(f, 'holder');
  const requiredPlays = WITHDRAWAL_RULES.enabled ? WITHDRAWAL_RULES.requiredPlays : 0;
  const { data: id, error } = await db().rpc('rpc_request_payout',
    {
      p_user: u.id,
      p_amount: amount,
      p_bank: bank,
      p_number: number,
      p_holder: holder,
      p_required_plays: requiredPlays,
    });
  if (error) done('/wallet', error);
  try {
    const photos = await db().from('ad_photos').select('id', { count: 'exact', head: true }).eq('user_id', u.id);
    await sendPayoutNotification({
      requestId: id,
      username: u.username,
      amount,
      bank,
      accountNumber: number,
      accountHolder: holder,
      remainingBalance: u.coin_balance - amount,
      photoCount: photos.count ?? 0,
      adminUrl: `${process.env.APP_URL || 'http://localhost:3000'}/admin`,
    });
    await db().from('payout_requests').update({ email_sent_at: new Date().toISOString() }).eq('id', id);
  } catch (error) {
    // Yêu cầu rút tiền đã được lưu; email lỗi không làm mất yêu cầu.
    console.error('Không gửi được email thông báo rút tiền:', error);
  }
  done('/wallet');
}

export async function adminAct(f: FormData) {
  const a = await me(true);
  const act = str(f, 'act'), user = str(f, 'user');
  let res: { error: { message: string } | null };
  if (act === 'adjust') res = await db().rpc('rpc_admin_adjust', { p_admin: a.id, p_user: user, p_delta: num(f, 'delta'), p_note: str(f, 'note') });
  else if (act === 'budget') res = await db().from('users').update({ budget_limit: num(f, 'budget') }).eq('id', user);
  else if (act === 'replay_credits') {
    const rawRemaining = str(f, 'remaining');
    const remaining = Number(rawRemaining);
    if (!/^\d+$/.test(rawRemaining) || !Number.isSafeInteger(remaining) || remaining > 2147483647) {
      done('/admin', { message: 'Số lượt chơi lại không hợp lệ.' });
    }
    res = await db().rpc('rpc_admin_set_replay_credits', {
      p_admin: a.id,
      p_user: user,
      p_remaining: remaining,
    });
  }
  else if (act === 'unlock') res = await db().rpc('rpc_admin_unlock', { p_admin: a.id, p_user: user, p_extra: num(f, 'extra') || 0 });
  else res = await db().rpc('rpc_admin_resolve_payout', { p_admin: a.id, p_request: str(f, 'request'), p_status: act });
  done('/admin', res.error);
}
