import { redirect } from 'next/navigation';
import { db, me } from '@/lib/server';
import { startGame } from '../actions';

export default async function Page({ searchParams }: { searchParams: Promise<{ e?: string; ready?: string }> }) {
  const user = await me();
  const { e, ready } = await searchParams;
  const [sessionResult, completedResult] = await Promise.all([
    db().from('game_sessions').select('id,status')
      .eq('user_id', user.id).in('status', ['ready', 'playing', 'won'])
      .order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db().from('game_sessions').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).in('status', ['rerolled', 'claimed']),
  ]);
  if (sessionResult.error) throw new Error(`Không tải được phiên chơi: ${sessionResult.error.message}`);
  if (completedResult.error) throw new Error(`Không tải được lịch sử chơi: ${completedResult.error.message}`);
  const session = sessionResult.data;
  if (session?.status === 'playing') redirect(`/game?session=${session.id}`);
  if (session?.status === 'won') redirect(`/reward?session=${session.id}`);
  const canStart = session?.status === 'ready'
    || (completedResult.count ?? 0) === 0
    || Number(user.replay_credits ?? 0) > 0;

  return <main className="main">
    <a className="back-link" href="/">← Hướng dẫn</a>
    <div className="eyebrow">Bước 1 · Chọn trò chơi</div>
    <h1 className="page-title">Bạn muốn chơi game nào?</h1>
    <p className="subtitle">Chọn một game. Lượt chơi chỉ bắt đầu khi bạn nhấn nút bên dưới.</p>
    {(e || !canStart) && <p className="err">{e || 'Bạn đã hết lượt chơi lại.'}</p>}
    {ready && <p className="success">Ảnh đã lưu thành công. Phiên mới của bạn đã sẵn sàng.</p>}
    {canStart && <form action={startGame}>
        <div className="grid game-options">
          <label className="card game-option">
            <input type="radio" name="game" value="pots" defaultChecked required/>
            <span className="game-option-icon">🏺</span><span><b>Chọn chiếc bình</b><small>Đoán đúng chiếc bình có kho báu.</small></span>
          </label>
          <label className="card game-option">
            <input type="radio" name="game" value="spaceship" required/>
            <span className="game-option-icon">🚀</span><span><b>Phi thuyền không gian</b><small>Chọn đúng làn đường có mục tiêu.</small></span>
          </label>
        </div>
        <div className="actions">
          <button className="btn pink" type="submit">BẮT ĐẦU CHƠI</button>
          <a className="btn secondary" href="/">Quay lại hướng dẫn</a>
        </div>
      </form>}
  </main>;
}
