import 'server-only';
import { db } from './server';

export async function getCompletedPlays(userId: string) {
  const { count, error } = await db().from('game_sessions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('status', ['won', 'rerolled', 'claimed']);
  if (error) throw new Error(`Không tải được số lượt chơi đã hoàn thành: ${error.message}`);
  return count ?? 0;
}

export async function hasClaimedSpecialReward(userId: string) {
  const { data, error } = await db().from('game_action_logs')
    .select('id')
    .eq('user_id', userId)
    .eq('action_type', 'SPECIAL_REWARD_CLAIMED')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Không kiểm tra được trạng thái quà đặc biệt: ${error.message}`);
  return data !== null;
}

export async function hasClaimedReward(userId: string) {
  const [claimResult, sessionResult, logResult] = await Promise.all([
    db().from('reward_claims').select('id').eq('user_id', userId).limit(1).maybeSingle(),
    db().from('game_sessions').select('id').eq('user_id', userId).eq('status', 'claimed').limit(1).maybeSingle(),
    db().from('game_action_logs').select('id').eq('user_id', userId).eq('action_type', 'REWARD_CLAIMED').limit(1).maybeSingle(),
  ]);
  const error = claimResult.error || sessionResult.error || logResult.error;
  if (error) throw new Error(`Không kiểm tra được trạng thái chốt thưởng: ${error.message}`);
  return claimResult.data !== null || sessionResult.data !== null || logResult.data !== null;
}
