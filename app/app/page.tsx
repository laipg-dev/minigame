import { me } from '@/lib/server';

export default async function Page() {
  const user = await me();
  return <main className="main">
    <section className="hero">
      <div className="hero-grid">
        <div>
          <div className="eyebrow">Hướng dẫn · Xin chào {user.username}</div>
          <h1 className="page-title">Chơi vui,<br/>nhận quà bất ngờ!</h1>
          <p className="subtitle">Chọn trò chơi yêu thích, hoàn thành thử thách để xem phần thưởng và chốt tiền vào ví.</p>
          <div className="actions">
            <a className="btn pink" href="/play">BẮT ĐẦU GAME <span>→</span></a>
            <a className="btn secondary" href="/wallet">Xem ví của tôi</a>
          </div>
        </div>
        <div className="hero-art">🎁</div>
      </div>
    </section>
    <div className="section-head"><div><div className="eyebrow">Cách chơi</div><h2>Ba bước nhận thưởng</h2></div></div>
    <div className="grid guide-steps">
      <section className="card"><div className="gift-emoji" style={{fontSize:32}}>🎮</div><b>01. Chọn game</b><p className="muted">Chọn một trò chơi và bắt đầu lượt mới.</p></section>
      <section className="card"><div className="gift-emoji" style={{fontSize:32}}>🏆</div><b>02. Hoàn thành thử thách</b><p className="muted">Chơi đến khi chiến thắng để xem phần thưởng của lượt.</p></section>
      <section className="card"><div className="gift-emoji" style={{fontSize:32}}>💰</div><b>03. Chốt tiền</b><p className="muted">Chốt tiền để cộng phần thưởng vào ví của bạn.</p></section>
    </div>
  </main>;
}
