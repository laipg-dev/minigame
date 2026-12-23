'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { claim } from '../actions';

type BoxPhase = 'closed' | 'opening' | 'open';
const OPENING_DURATION_MS = 1250;

function ClaimButton({ pending }: { pending: boolean }) {
  return <button className="btn pink" type="submit" disabled={pending}>
    {pending ? 'ĐANG NHẬN THƯỞNG…' : 'Nhận thưởng'}
  </button>;
}

export default function RewardBox({
  session,
  amount,
  milestone,
  canReplay,
}: {
  session: string;
  amount: number;
  milestone: boolean;
  canReplay: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<BoxPhase>('closed');
  const [continuing, setContinuing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<BoxPhase>('closed');
  const milestoneEffect = milestone && phase === 'open';

  useEffect(() => () => {
    if (openTimer.current !== null) clearTimeout(openTimer.current);
  }, []);

  function openBox() {
    if (phaseRef.current !== 'closed') return;
    phaseRef.current = 'opening';
    setPhase('opening');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      phaseRef.current = 'open';
      setPhase('open');
      return;
    }
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      phaseRef.current = 'open';
      setPhase('open');
    }, OPENING_DURATION_MS);
  }

  return <section className={`reward-box-card ${phase}${milestoneEffect ? ' milestone' : ''}`} aria-live="polite">
    <button
      className="gift-box-trigger"
      type="button"
      onClick={openBox}
      disabled={phase !== 'closed'}
      aria-label={phase === 'closed' ? 'Chạm để mở hộp quà' : phase === 'opening' ? 'Hộp quà đang mở' : 'Hộp quà đã mở'}
    >
      <div className={`gift-box-art ${phase}${milestoneEffect ? ' milestone' : ''}`} aria-hidden="true">
        <span className="gift-box-lid"><i/></span>
        <span className="gift-box-body"><i/></span>
        {phase !== 'closed' && <span className="gift-sparkle">✦</span>}
      </div>
      {phase === 'closed' && <span className="reward-prompt">Chạm vào hộp quà để mở</span>}
      {phase === 'opening' && <span className="reward-prompt" role="status">Hộp quà đang mở...</span>}
    </button>
    {phase === 'open' && <>
      <p className="reward-prompt">Phần thưởng của bạn</p>
      <div className="reward" aria-label={`Phần thưởng ${amount.toLocaleString('vi-VN')} đồng`}>
        {amount.toLocaleString('vi-VN')}đ
      </div>
      <div className="reward-choice">
        <div className="choice-message">{canReplay
          ? 'Bạn muốn nhận phần thưởng hiện tại hay chơi lại để nhận phần thưởng khác? Nếu chọn chơi lại, phần thưởng hiện tại sẽ bị bỏ qua.'
          : 'Bạn đã hết lượt chơi lại.'}
        </div>
        <form action={claim} onSubmit={() => setClaiming(true)}>
          <input type="hidden" name="session" value={session}/>
          <ClaimButton pending={claiming || continuing}/>
        </form>
        {canReplay && <button className="btn secondary" type="button" disabled={claiming || continuing} onClick={() => {
            setContinuing(true);
            router.push(`/camera?session=${session}`);
          }}>
            {continuing ? 'ĐANG MỞ CAMERA…' : 'Chơi lại'}
          </button>}
      </div>
    </>}
    <style jsx global>{`
      .reward-box-card{width:min(540px,100%);padding:26px 22px;border:1px solid #9c8bff55;border-radius:26px;background:radial-gradient(circle at 50% 0,#7253ba44,transparent 55%),linear-gradient(145deg,#24234a,#18233e);box-shadow:0 24px 70px #0005;text-align:center}
      .reward-box-card.milestone{border-color:#ffdc78;background:radial-gradient(circle at 50% 0,#ffd46a55,transparent 58%),linear-gradient(145deg,#433b4b,#24233f);box-shadow:0 0 34px #ffc84e77,0 24px 70px #0007;animation:milestoneGlow 1s ease-in-out 1}
      .reward-box-card.milestone .gift-box-body{box-shadow:0 0 38px #ffd34d99}
      .gift-box-art.milestone:before,.gift-box-art.milestone:after{content:'✦';position:absolute;z-index:3;color:#ffe78a;font-size:27px;text-shadow:0 0 18px #ffc84e;animation:milestoneSparkle 1s ease-in-out 1}
      .gift-box-art.milestone:before{left:4px;top:30px}
      .gift-box-art.milestone:after{right:4px;top:55px;animation-delay:.25s}
      .reward-prompt{display:block;max-width:420px;margin:14px auto 20px;color:#e8edff;font-size:17px;font-weight:800}
      .gift-box-trigger{display:block;width:100%;padding:0;border:0;border-radius:20px;background:transparent;color:inherit;cursor:pointer}
      .gift-box-trigger:disabled{cursor:default}
      .gift-box-trigger:focus-visible{outline:3px solid #ffe598;outline-offset:5px}
      .gift-box-art{position:relative;width:150px;height:142px;margin:0 auto 18px;filter:drop-shadow(0 14px 18px #05071199)}
      .gift-box-art.closed{animation:giftBoxIdle 2.4s ease-in-out infinite}
      .gift-box-art.open .gift-box-lid{transform:translate(-18px,-52px) rotate(-24deg)}
      .gift-box-body{position:absolute;left:18px;right:18px;bottom:5px;height:88px;border:2px solid #ffd979;border-radius:12px 12px 17px 17px;background:linear-gradient(135deg,#ff8ab9,#a84483 58%,#592d7d);overflow:hidden}
      .gift-box-body:before{content:'';position:absolute;left:48%;top:0;bottom:0;width:17px;background:linear-gradient(90deg,#f6c768,#fff0aa,#d39a36)}
      .gift-box-body i{position:absolute;left:0;right:0;top:0;height:15px;background:linear-gradient(90deg,#e8b64d,#fff0aa,#c88d2d)}
      .gift-box-lid{position:absolute;z-index:2;left:9px;right:9px;bottom:83px;height:29px;border:2px solid #ffe598;border-radius:9px;background:linear-gradient(100deg,#f0bd51,#fff0ac 48%,#d89b30);transform-origin:12% 100%;transition:transform .8s cubic-bezier(.2,.75,.25,1),translate .8s}
      .gift-box-lid:before,.gift-box-lid:after{content:'';position:absolute;bottom:16px;width:43px;height:31px;border:5px solid #f8d77d;border-radius:50% 50% 8px 50%}
      .gift-box-lid:before{left:27px;transform:rotate(25deg)}
      .gift-box-lid:after{right:27px;transform:scaleX(-1) rotate(25deg)}
      .gift-box-lid i{position:absolute;left:calc(50% - 7px);top:0;bottom:0;width:14px;background:#fff0aa}
      .gift-box-art.opening .gift-box-lid,.gift-box-art.open .gift-box-lid{transform:translate(-18px,-52px) rotate(-24deg)}
      .gift-box-art.opening .gift-box-body{animation:giftBoxBounce .8s ease-in-out}
      .gift-box-art.open .gift-box-body{box-shadow:0 0 34px #ffc96b77}
      .gift-sparkle{position:absolute;z-index:3;left:50%;top:5px;color:#fff0a1;font-size:42px;transform:translateX(-50%);text-shadow:0 0 26px #ffc96b;animation:rewardSparklePop .5s ease-out}
      .reward-box-card .reward{margin:2px 0 17px}
      .reward-choice{display:flex;justify-content:center;flex-wrap:wrap;gap:12px}
      .reward-choice form{display:flex}
      .reward-choice .btn{min-width:190px}
      .choice-message{flex-basis:100%;max-width:470px;margin:10px auto 4px;padding:14px 16px;border:1px solid #8191bd55;border-radius:16px;background:#101a34aa;color:#e8edff;line-height:1.55}
      .reward-choice .btn:disabled{opacity:.6;cursor:not-allowed}
      @keyframes giftBoxIdle{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-5px) rotate(-1deg)}}
      @keyframes giftBoxBounce{0%,100%{transform:translateY(0)}45%{transform:translateY(9px) scale(1.04)}}
      @keyframes rewardSparklePop{from{opacity:0;transform:translate(-50%,12px) scale(.6)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
      @keyframes milestoneGlow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.16)}}
      @keyframes milestoneSparkle{from{opacity:.45;transform:scale(.75) rotate(-12deg)}to{opacity:1;transform:scale(1.15) rotate(12deg)}}
      @media(max-width:520px){.reward-box-card{padding:22px 15px}.reward-choice,.reward-choice form,.reward-choice .btn{width:100%}}
      @media(prefers-reduced-motion:reduce){.gift-box-lid{transition:none}.gift-box-art.closed,.gift-box-art.opening .gift-box-body{animation:none}.gift-sparkle{animation:none}.reward-box-card.milestone,.gift-box-art.milestone:before,.gift-box-art.milestone:after{animation:none}}
    `}</style>
  </section>;
}
