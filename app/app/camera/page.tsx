import { redirect } from 'next/navigation';
import { db, me } from '@/lib/server';
import Camera from './Camera';
import { hasClaimedReward } from '@/lib/completed-plays';

export default async function Page({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const user = await me();
  const { session: sessionId } = await searchParams;
  if (!sessionId) redirect('/play');
  const { data: session, error } = await db().from('game_sessions').select('id,status')
    .eq('id', sessionId).eq('user_id', user.id).in('status', ['won', 'rerolled']).maybeSingle();
  if (error) throw new Error(`Không tải được phiên thưởng: ${error.message}`);
  if (!session) redirect('/play');
  const claimed = await hasClaimedReward(user.id);
  if (claimed && Number(user.replay_credits ?? 0) <= 0) {
    const message = encodeURIComponent('Bạn đã hết lượt chơi lại.');
    if (session.status === 'won') redirect(`/reward?session=${session.id}&e=${message}`);
    redirect(`/play?e=${message}`);
  }

  return <main className="main">
    <a className="back-link" href={session.status === 'won' ? `/reward?session=${session.id}` : '/play'}>← Quay lại</a>
    <div className="eyebrow">Bước 3 · Chụp ảnh</div>
    <h1 className="page-title">Xác nhận chơi lại</h1>
    <p className="subtitle">Mở camera, chụp ảnh và xác nhận để lưu ảnh. Sau khi lưu thành công, phiên mới sẽ sẵn sàng ở màn hình chọn game.</p>
    <section className="card camera-card"><Camera session={session.id}/></section>
  </main>;
}
