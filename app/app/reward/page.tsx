import { redirect } from 'next/navigation';
import { db, me } from '@/lib/server';
import { SPECIAL_REWARD_RULES } from '@/lib/config/special-reward';
import { getCompletedPlays, hasClaimedSpecialReward, hasClaimedReward } from '@/lib/completed-plays';
import RewardBox from './RewardBox';

export default async function Page({ searchParams }: { searchParams: Promise<{ session?: string; e?: string }> }) {
  const user = await me();
  const { session: sessionId, e } = await searchParams;
  let query = db().from('game_sessions').select('id,reward_amount').eq('user_id', user.id).eq('status', 'won');
  if (sessionId) query = query.eq('id', sessionId);
  const { data: session, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`Không tải được phần thưởng: ${error.message}`);
  if (!session) redirect('/play');

  const completedPlays = SPECIAL_REWARD_RULES.enabled
    ? await getCompletedPlays(user.id)
    : 0;
  const isMilestoneReward = SPECIAL_REWARD_RULES.enabled
    && completedPlays >= SPECIAL_REWARD_RULES.requiredPlays
    && !(await hasClaimedSpecialReward(user.id));
  const claimed = await hasClaimedReward(user.id);
  const canReplay = !claimed || Number(user.replay_credits ?? 0) > 0;

  return <main className="main reward-screen">
    {e && <p className="err">{e}</p>}
    <RewardBox
      session={session.id}
      amount={isMilestoneReward ? 500_000 : Number(session.reward_amount)}
      milestone={isMilestoneReward}
      canReplay={canReplay}
    />
  </main>;
}
