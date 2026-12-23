import { redirect } from 'next/navigation';
import { db, me } from '@/lib/server';
import GameBoard from './GameBoard';

export default async function Page({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const user = await me();
  const { session: sessionId } = await searchParams;
  if (!sessionId) redirect('/play');
  const { data: session, error } = await db().from('game_sessions').select('id,game_type,status,target_index')
    .eq('id', sessionId).eq('user_id', user.id).maybeSingle();
  if (error) throw new Error(`Không tải được game: ${error.message}`);
  if (!session || session.status === 'ready') redirect('/play');
  if (session.status === 'won') redirect(`/reward?session=${session.id}`);
  if (session.status !== 'playing') redirect('/play');
  let roundWins = 0;
  let roundLosses = 0;
  if (session.game_type === 'pots') {
    const { data: rounds, error: roundsError } = await db().from('game_action_logs')
      .select('action_type').eq('session_id', session.id)
      .in('action_type', ['POT_ROUND_WON', 'POT_ROUND_LOST']);
    if (roundsError) throw new Error(`Không tải được tiến độ game Đoán Hũ: ${roundsError.message}`);
    roundWins = rounds?.filter(round => round.action_type === 'POT_ROUND_WON').length ?? 0;
    roundLosses = rounds?.filter(round => round.action_type === 'POT_ROUND_LOST').length ?? 0;
  }

  return <main className="main">
    <a className="back-link" href="/">← Hướng dẫn</a>
    <div className="eyebrow">Bước 2 · Hoàn thành thử thách</div>
    <h1 className="page-title">{session.game_type === 'pots' ? 'Chọn chiếc bình' : 'Phi thuyền không gian'}</h1>
    <GameBoard session={session.id} game={session.game_type} targetIndex={session.target_index}
      initialRoundWins={roundWins} initialRoundLosses={roundLosses}/>
  </main>;
}
