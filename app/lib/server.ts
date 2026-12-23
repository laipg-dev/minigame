import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createHmac, timingSafeEqual } from 'node:crypto';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const db = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);

const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('SESSION_SECRET phải có ít nhất 32 ký tự');
  return value;
};
function sign(value: string) {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}
export function createSession(userId: string) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
function verifySession(token: string) {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return typeof data.sub === 'string' && data.exp > Date.now() ? data.sub as string : null;
  } catch { return null; }
}

export async function currentUser() {
  const token = (await cookies()).get('token')?.value;
  const id = token ? verifySession(token) : null;
  if (!id) return null;
  const { data: user, error } = await db().from('users').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`Không thể kiểm tra phiên đăng nhập: ${error.message}`);
  return user;
}

export async function me(admin = false) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (admin && user.role !== 'admin') redirect('/play');
  return user;
}
