import { db, me } from '@/lib/server';
import { payout } from '../actions';
import { WITHDRAWAL_RULES } from '@/lib/config/withdrawal';

export default async function Page({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const u = await me(), { e } = await searchParams;
  const d = db();
  const [{ data: log }, { data: requests }] = await Promise.all([
    d.from('wallet_ledger').select('*').eq('user_id', u.id).order('created_at', { ascending: false }).limit(30),
    d.from('payout_requests').select('*').eq('user_id', u.id).order('created_at', { ascending: false }).limit(10),
  ]);
  const { data: completedSessions } = await d.from('game_sessions')
    .select('id')
    .eq('user_id', u.id)
    .in('status', ['won', 'rerolled', 'claimed']);
  const completedPlays = completedSessions?.length ?? 0;
  const requiredPlays = WITHDRAWAL_RULES.enabled ? WITHDRAWAL_RULES.requiredPlays : 0;
  const remainingPlays = Math.max(requiredPlays - completedPlays, 0);
  const withdrawalAllowed = remainingPlays === 0;
  const payoutLimit = Math.max(Math.min(u.coin_balance, u.budget_limit), 0);
  return <main className="main"><div className="eyebrow">Tài sản của bạn</div><h1 className="page-title">Ví thưởng</h1><p className="subtitle">Theo dõi số dư, lịch sử biến động và gửi yêu cầu đổi tiền.</p>
    {e && <p className="err">{e}</p>}
    <section className="hero" style={{marginTop:24}}><div className="hero-grid"><div><div className="eyebrow">SỐ DƯ CÓ THỂ SỬ DỤNG</div><div className="reward">{u.coin_balance.toLocaleString('vi-VN')}đ</div><p className="subtitle">Số dư được cập nhật sau khi chốt quà hoặc gửi yêu cầu rút tiền.</p></div><div className="hero-art">💎</div></div></section>
    <div className="grid two" style={{marginTop:20,alignItems:'start'}}><section className="card"><div className="eyebrow">Cash out</div><h2>Gửi yêu cầu đổi tiền</h2>
      {WITHDRAWAL_RULES.enabled && !withdrawalAllowed && <p className="err">Bạn cần hoàn thành thêm lượt chơi để được rút tiền.</p>}
      <p className="muted">Điền chính xác thông tin tài khoản ngân hàng. Admin sẽ nhận được email thông báo để xử lý.</p>
      {u.coin_balance > 0 && withdrawalAllowed ? <form action={payout} className="form"><div className="field"><label>NGÂN HÀNG</label><input name="bank" placeholder="VD: Vietcombank, MB Bank..." required/></div><div className="field"><label>SỐ TÀI KHOẢN</label><input name="number" placeholder="Nhập số tài khoản" inputMode="numeric" required/></div><div className="field"><label>CHỦ TÀI KHOẢN</label><input name="holder" placeholder="Họ và tên không dấu" required/></div><div className="field"><label>SỐ TIỀN MUỐN ĐỔI (VNĐ)</label><input name="amount" type="number" min={1} max={payoutLimit} placeholder={`Tối đa ${payoutLimit}`} required/></div><div className="pill wait">Số dư tối đa: {payoutLimit.toLocaleString('vi-VN')}đ</div><button className="btn" type="submit">Gửi yêu cầu đổi tiền →</button></form> : !withdrawalAllowed ? <div className="empty">Nút rút tiền đang khóa cho đến khi đủ số lượt chơi yêu cầu.</div> : u.coin_balance <= 0 ? <div className="empty">Ví của bạn chưa có số dư. Hãy tham gia vòng chơi để nhận thưởng.</div> : <div className="empty">Ngân sách rút tiền hiện tại không còn khả dụng.</div>}</section>
    <section className="card"><div className="eyebrow">Withdrawal tracking</div><h2>Yêu cầu gần đây</h2>{requests?.length ? requests.map(r=><div key={r.id} style={{padding:'13px 0',borderBottom:'1px solid var(--line)'}}><div style={{display:'flex',justifyContent:'space-between',gap:10}}><b>{Number(r.amount).toLocaleString('vi-VN')}đ</b><span className={`pill ${r.status==='paid'?'good':r.status==='rejected'?'bad':'wait'}`}>{r.status==='paid'?'Đã chuyển':r.status==='rejected'?'Từ chối':'Đang chờ'}</span></div><div className="muted" style={{fontSize:12}}>{r.bank_name} · {r.account_number}</div><div className="muted" style={{fontSize:11}}>{new Date(r.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</div></div>) : <div className="empty">Chưa có yêu cầu đổi tiền nào.</div>}</section></div>
    <div className="section-head"><div><div className="eyebrow">Transaction history</div><h2>Lịch sử ví</h2></div></div><section className="card"><div className="table-wrap"><table><thead><tr><th>Thời gian</th><th>Nội dung</th><th>Biến động</th><th>Số dư sau giao dịch</th></tr></thead><tbody>{log?.map(l=><tr key={l.id}><td>{new Date(l.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</td><td>{l.note || l.source_type}</td><td style={{fontWeight:800,color:l.delta>=0?'var(--green)':'var(--pink)'}}>{l.delta>0?'+':''}{Number(l.delta).toLocaleString('vi-VN')}đ</td><td>{Number(l.balance_after).toLocaleString('vi-VN')}đ</td></tr>)}</tbody></table>{!log?.length&&<div className="empty">Chưa có giao dịch trong ví.</div>}</div></section>
  </main>;
}
