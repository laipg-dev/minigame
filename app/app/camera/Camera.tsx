'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { reroll } from '../actions';

type FrameId = 'none' | 'korean' | 'retro' | 'magazine' | 'y2k' | 'postcard';

const FRAMES: { id: FrameId; name: string; description: string }[] = [
  { id: 'none', name: 'Không khung', description: 'Ảnh gốc, không viền' },
  { id: 'korean', name: 'Korean 4-cut', description: 'Dải ảnh đen trắng 4 ô' },
  { id: 'retro', name: 'Retro Film', description: 'Viền phim màu hoài cổ' },
  { id: 'magazine', name: 'Magazine', description: 'Bìa tạp chí thời trang' },
  { id: 'y2k', name: 'Y2K Neon', description: 'Ánh kim và sắc neon' },
  { id: 'postcard', name: 'Travel Postcard', description: 'Bưu thiếp du lịch' },
];

function loadPhoto(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không thể đọc ảnh vừa chụp.'));
    image.src = source;
  });
}

function drawContain(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number) {
  let current = canvas;
  let currentQuality = quality;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const image = current.toDataURL('image/jpeg', currentQuality);
    if (image.length <= 1_700_000) return image;
    currentQuality = 0.68;
    if (attempt < 4) {
      const smaller = document.createElement('canvas');
      smaller.width = Math.max(1, Math.round(current.width * 0.75));
      smaller.height = Math.max(1, Math.round(current.height * 0.75));
      const context = smaller.getContext('2d');
      if (!context) throw new Error('Không thể tối ưu dung lượng ảnh.');
      context.drawImage(current, 0, 0, smaller.width, smaller.height);
      current = smaller;
    }
  }
  throw new Error('Ảnh quá lớn để tải lên. Vui lòng chụp lại.');
}

async function composePhoto(frame: FrameId, sources: string[]) {
  if (!sources.length) throw new Error('Chưa có ảnh để ghép.');
  if (frame === 'none') return sources[0];
  if (frame === 'korean' && sources.length !== 4) {
    throw new Error('Khung Korean 4-cut cần đủ bốn ảnh.');
  }

  const images = await Promise.all(sources.map(loadPhoto));
  const scale = Math.min(1, 900 / images[0].naturalWidth, 700 / images[0].naturalHeight);
  const photoWidth = Math.max(1, Math.round(images[0].naturalWidth * scale));
  const photoHeight = Math.max(1, Math.round(images[0].naturalHeight * scale));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Không thể tạo ảnh khung. Vui lòng thử lại.');

  if (frame === 'korean') {
    const padding = 28;
    const header = 82;
    const gap = 18;
    const footer = 100;
    canvas.width = photoWidth + padding * 2;
    canvas.height = header + photoHeight * 4 + gap * 3 + footer + padding;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#171717';
    context.lineWidth = 3;
    context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    context.textAlign = 'center';
    context.fillStyle = '#111';
    context.font = '700 21px Arial, sans-serif';
    context.fillText('LITTLE MOMENTS', canvas.width / 2, 42);
    context.fillStyle = '#686868';
    context.font = '11px Arial, sans-serif';
    context.fillText('PHOTO BOOTH  ·  4 CUTS', canvas.width / 2, 62);

    images.forEach((image, index) => {
      const y = header + index * (photoHeight + gap);
      context.fillStyle = '#ededed';
      context.fillRect(padding, y, photoWidth, photoHeight);
      drawContain(context, image, padding, y, photoWidth, photoHeight);
      context.strokeStyle = '#222';
      context.lineWidth = 2;
      context.strokeRect(padding, y, photoWidth, photoHeight);
    });

    context.fillStyle = '#161616';
    context.font = '700 13px Arial, sans-serif';
    context.fillText('A DAY TO REMEMBER', canvas.width / 2, canvas.height - 47);
    context.fillStyle = '#777';
    context.font = '11px Arial, sans-serif';
    context.fillText(new Intl.DateTimeFormat('vi-VN').format(new Date()), canvas.width / 2, canvas.height - 27);
  } else if (frame === 'retro') {
    const side = 56;
    const top = 100;
    const bottom = 112;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    context.fillStyle = '#c88a55';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#f1dfbc';
    context.fillRect(side, top, photoWidth, photoHeight);
    drawContain(context, images[0], side, top, photoWidth, photoHeight);
    context.strokeStyle = '#74492f';
    context.lineWidth = 3;
    context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
    for (let y = 20; y < canvas.height - 10; y += 34) {
      context.fillStyle = '#f4dfbb';
      context.fillRect(19, y, 22, 15);
      context.fillRect(canvas.width - 41, y, 22, 15);
    }
    context.textAlign = 'center';
    context.fillStyle = '#593a2c';
    context.font = '700 17px Georgia, serif';
    context.fillText('ANALOG MEMORIES', canvas.width / 2, 58);
    context.font = 'italic 17px Georgia, serif';
    context.fillText('keep this moment', canvas.width / 2, canvas.height - 47);
  } else if (frame === 'magazine') {
    const side = 36;
    const top = 158;
    const bottom = 136;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    context.fillStyle = '#101012';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#f5eddf';
    context.textAlign = 'left';
    context.font = '700 12px Arial, sans-serif';
    context.fillText('STYLE  /  CULTURE  /  PEOPLE', side, 28);
    context.fillStyle = '#fff';
    context.font = `900 ${Math.max(30, Math.round(photoWidth * 0.085))}px Georgia, serif`;
    context.fillText('THE MOMENT', side, 94);
    context.fillStyle = '#f5eddf';
    context.font = '12px Arial, sans-serif';
    context.fillText('ISSUE NO. 01     •     YOUR COVER STORY', side, 125);
    drawContain(context, images[0], side, top, photoWidth, photoHeight);
    context.fillStyle = '#f5eddf';
    context.font = '700 18px Georgia, serif';
    context.fillText('MADE OF MEMORIES', side, canvas.height - 78);
    context.font = '11px Arial, sans-serif';
    context.fillText('A portrait worth keeping.', side, canvas.height - 51);
    context.textAlign = 'right';
    context.fillText(new Intl.DateTimeFormat('vi-VN').format(new Date()), canvas.width - side, canvas.height - 51);
  } else if (frame === 'y2k') {
    const side = 38;
    const top = 106;
    const bottom = 112;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#c88cff');
    gradient.addColorStop(0.48, '#6b8dff');
    gradient.addColorStop(1, '#62e8eb');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#f7f4ff';
    context.fillRect(10, 10, canvas.width - 20, canvas.height - 20);
    context.fillStyle = '#1a1632';
    context.fillRect(18, 18, canvas.width - 36, canvas.height - 36);
    drawContain(context, images[0], side, top, photoWidth, photoHeight);
    context.textAlign = 'center';
    context.fillStyle = '#f7f4ff';
    context.font = '800 20px Arial, sans-serif';
    context.fillText('✦  FUTURE / FOREVER  ✦', canvas.width / 2, 55);
    context.font = '700 24px Arial, sans-serif';
    context.fillText('DREAM IN COLOR  ·  2000+', canvas.width / 2, canvas.height - 48);
  } else {
    const side = 48;
    const top = 136;
    const bottom = 150;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    context.fillStyle = '#ead8b4';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#92714f';
    context.lineWidth = 3;
    context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
    context.fillStyle = '#493d32';
    context.textAlign = 'left';
    context.font = '700 24px Georgia, serif';
    context.fillText('GREETINGS FROM', side, 43);
    context.font = 'italic 30px Georgia, serif';
    context.fillText('Somewhere lovely', side, 82);
    context.fillStyle = '#f6eddb';
    context.fillRect(canvas.width - 100, 22, 48, 66);
    context.strokeStyle = '#9c644a';
    context.lineWidth = 2;
    context.strokeRect(canvas.width - 100, 22, 48, 66);
    context.textAlign = 'center';
    context.fillStyle = '#9c644a';
    context.font = '700 11px Arial, sans-serif';
    context.fillText('POST', canvas.width - 76, 58);
    context.beginPath();
    context.arc(canvas.width - 76, 42, 9, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#f6eddb';
    context.fillRect(side - 8, top - 8, photoWidth + 16, photoHeight + 16);
    drawContain(context, images[0], side, top, photoWidth, photoHeight);
    context.strokeStyle = '#aa8760';
    context.setLineDash([3, 7]);
    context.beginPath();
    context.moveTo(side, canvas.height - 57);
    context.lineTo(canvas.width - side, canvas.height - 57);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = '#493d32';
    context.textAlign = 'left';
    context.font = 'italic 21px Georgia, serif';
    context.fillText('wish you were here', side, canvas.height - 24);
    context.textAlign = 'right';
    context.font = '11px Arial, sans-serif';
    context.fillText(new Intl.DateTimeFormat('vi-VN').format(new Date()), canvas.width - side, canvas.height - 24);
  }

  return encodeJpeg(canvas, 0.82);
}

function FrameSample({ frame }: { frame: FrameId }) {
  if (frame === 'korean') {
    return <div className="sample-korean">{[0, 1, 2, 3].map(item => <i key={item} />)}</div>;
  }
  if (frame === 'retro') {
    return <div className="sample-retro"><i /><b /><i /></div>;
  }
  if (frame === 'magazine') {
    return <div className="sample-magazine"><b>THE<br />MOMENT</b><i /></div>;
  }
  if (frame === 'y2k') {
    return <div className="sample-y2k"><b>✦</b><i /><strong>2000+</strong></div>;
  }
  if (frame === 'postcard') {
    return <div className="sample-postcard"><b>GREETINGS</b><i /><strong>✉</strong></div>;
  }
  return <div className="sample-none"><i /></div>;
}

function FrameGallery({
  selected,
  onSelect,
  disabled,
}: {
  selected: FrameId;
  onSelect: (frame: FrameId) => void;
  disabled: boolean;
}) {
  return <div className="frame-gallery" aria-label="Thư viện khung ảnh">
    {FRAMES.map(frame => <button
      className={`frame-option${selected === frame.id ? ' is-selected' : ''}`}
      type="button"
      key={frame.id}
      aria-pressed={selected === frame.id}
      disabled={disabled}
      onClick={() => onSelect(frame.id)}
    >
      <span className={`frame-thumb thumb-${frame.id}`}><FrameSample frame={frame.id}/></span>
      <span className="frame-name">{frame.name}</span>
      <span className="frame-description">{frame.description}</span>
    </button>)}
  </div>;
}

function LiveFrame({ frame, video }: { frame: Exclude<FrameId, 'korean'>; video: ReactNode }) {
  if (frame === 'none') return <div className="live-frame live-none">{video}</div>;
  if (frame === 'retro') {
    return <div className="live-frame live-retro"><b>ANALOG MEMORIES</b>{video}<i>keep this moment</i></div>;
  }
  if (frame === 'magazine') {
    return <div className="live-frame live-magazine"><b>THE MOMENT</b><small>STYLE / CULTURE / YOU</small>{video}<i>MADE OF MEMORIES</i></div>;
  }
  if (frame === 'y2k') {
    return <div className="live-frame live-y2k"><b>✦ FUTURE / FOREVER ✦</b>{video}<i>DREAM IN COLOR · 2000+</i></div>;
  }
  return <div className="live-frame live-postcard"><b>GREETINGS FROM</b><strong>Somewhere lovely</strong><span className="live-stamp">✉</span>{video}<i>wish you were here</i></div>;
}

export default function Camera({ session }: { session: string }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream>();
  const [frame, setFrame] = useState<FrameId>('korean');
  const [captures, setCaptures] = useState<string[]>([]);
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream, frame, captures]);

  useEffect(() => () => stream?.getTracks().forEach(track => track.stop()), [stream]);

  async function openCamera() {
    setErr('');
    try {
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      setStream(cameraStream);
    } catch {
      setErr('Không mở được camera. Hãy cấp quyền truy cập camera trong trình duyệt.');
    }
  }

  async function shoot() {
    const element = video.current;
    if (!element || !element.videoWidth) {
      setErr('Camera chưa sẵn sàng. Vui lòng đợi hình ảnh hiển thị rồi chụp lại.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setErr('Không thể xử lý ảnh từ camera. Vui lòng thử lại.');
      return;
    }

    context.drawImage(element, 0, 0);
    let snapshot: string;
    try {
      snapshot = encodeJpeg(canvas, 0.9);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Không thể tối ưu dung lượng ảnh.');
      return;
    }
    setErr('');

    if (frame === 'korean') {
      const nextCaptures = [...captures, snapshot];
      setCaptures(nextCaptures);
      if (nextCaptures.length < 4) return;
      setComposing(true);
      try {
        setPhoto(await composePhoto(frame, nextCaptures));
      } catch (error) {
        setErr(error instanceof Error ? error.message : 'Không thể ghép ảnh. Vui lòng thử lại.');
      } finally {
        setComposing(false);
      }
      return;
    }

    setComposing(true);
    try {
      setPhoto(await composePhoto(frame, [snapshot]));
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Không thể ghép ảnh. Vui lòng thử lại.');
    } finally {
      setComposing(false);
    }
  }

  function chooseFrame(nextFrame: FrameId) {
    setFrame(nextFrame);
    setCaptures([]);
    setPhoto('');
    setErr('');
  }

  function retake() {
    setCaptures([]);
    setPhoto('');
    setErr('');
  }

  async function confirm() {
    setBusy(true);
    setErr('');
    try {
      const result = await reroll(session, photo);
      if (!result.ok || !result.newSession) {
        setErr(result.message || 'Không thể lưu ảnh và tạo phiên mới. Vui lòng thử lại.');
        return;
      }
      setStream(undefined);
      router.replace('/play?ready=1');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Có lỗi xảy ra khi lưu ảnh. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const selectedFrame = FRAMES.find(item => item.id === frame)!;
  const videoElement = <video className="booth-video" ref={video} autoPlay playsInline muted aria-label="Xem trước camera"/>;
  const activeCapture = captures.length;

  return <div className="photobooth">
    <div className="booth-heading">
      <span className="booth-kicker">PHOTO STUDIO</span>
      <h2>Chọn khung ảnh</h2>
      <p>Chọn phong cách bạn thích. Ảnh được ghép vào khung sau khi chụp.</p>
    </div>

    <FrameGallery selected={frame} onSelect={chooseFrame} disabled={busy || composing}/>

    {!photo && <div className="selected-frame-preview" aria-live="polite">
      <div className={`frame-sample-large sample-${frame}`}><FrameSample frame={frame}/></div>
      <div>
        <span className="preview-label">KHUNG ĐANG CHỌN</span>
        <strong>{selectedFrame.name}</strong>
        <p>{frame === 'korean'
          ? 'Chụp lần lượt 4 tư thế để tạo thành một dải photobooth 4 ô.'
          : `${selectedFrame.description}. Bạn có thể đổi khung trước khi chụp.`}</p>
      </div>
    </div>}

    {!stream && !photo && <button className="btn secondary booth-open" type="button" onClick={openCamera}>
      <span aria-hidden="true">📷</span> Mở camera
    </button>}

    {stream && !photo && <div className="live-preview-wrap">
      {frame === 'korean' ? <div className="korean-live" aria-label={`Dải ảnh ${activeCapture} trên 4`}>
        <div className="korean-live-heading">LITTLE MOMENTS <small>PHOTO BOOTH · 4 CUTS</small></div>
        {[0, 1, 2, 3].map(index => <div className="korean-live-slot" key={index}>
          {captures[index]
            ? <img src={captures[index]} alt={`Ảnh ${index + 1} trong dải 4-cut`}/>
            : index === activeCapture
              ? videoElement
              : <span>{String(index + 1).padStart(2, '0')}</span>}
        </div>)}
        <div className="korean-live-footer">A DAY TO REMEMBER</div>
      </div> : <LiveFrame frame={frame} video={videoElement}/>}

      <div className="capture-progress" aria-live="polite">
        {frame === 'korean' ? `Ảnh ${Math.min(activeCapture + 1, 4)} / 4 · ${activeCapture === 0 ? 'Chọn tư thế đầu tiên' : 'Tiếp tục đổi tư thế'}` : selectedFrame.name}
      </div>
      <div className="actions booth-actions">
        <button className="btn pink" type="button" onClick={shoot} disabled={composing}>
          {composing ? 'ĐANG GHÉP ẢNH…' : frame === 'korean' ? `CHỤP ẢNH (${Math.min(activeCapture + 1, 4)}/4)` : 'CHỤP ẢNH'}
        </button>
        {activeCapture > 0 && <button className="btn secondary" type="button" onClick={retake} disabled={composing}>
          Chụp lại từ đầu
        </button>}
      </div>
    </div>}

    {photo && <div className="photo-preview final-preview">
      <span className="preview-label">ẢNH ĐÃ GHÉP · {selectedFrame.name}</span>
      <img src={photo} alt={`Ảnh photobooth ${selectedFrame.name}`}/>
      <div className="actions booth-actions">
        <button className="btn secondary" type="button" onClick={retake} disabled={busy}>Chụp lại</button>
        <button className="btn pink" type="button" onClick={confirm} disabled={busy}>
          {busy ? 'ĐANG LƯU ẢNH…' : 'XÁC NHẬN'}
        </button>
      </div>
    </div>}

    {err && <p className="err" role="alert">{err}</p>}

    <style jsx>{`
      .photobooth { width: 100%; }
      .booth-heading { margin-bottom: 17px; }
      .booth-heading h2 { margin: 3px 0; font-size: 20px; letter-spacing: -.5px; }
      .booth-heading p { margin: 0; color: #98a6c5; font-size: 12px; }
      .booth-kicker,.preview-label { color: #53e5e3; font-size: 9px; font-weight: 800; letter-spacing: 1.7px; }
      .frame-gallery { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 9px; }
      .frame-option { display: grid; justify-items: start; gap: 3px; min-width: 0; padding: 9px; border: 1px solid rgba(161,179,225,.14); border-radius: 13px; color: #f5f7ff; background: rgba(11,18,35,.7); text-align: left; transition: border-color .18s, background .18s, transform .18s; }
      .frame-option:hover:not(:disabled) { transform: translateY(-2px); border-color: #53e5e388; }
      .frame-option.is-selected { border-color: #53e5e3; background: #15273a; box-shadow: 0 0 0 1px #53e5e344; }
      .frame-option:disabled { cursor: not-allowed; opacity: .6; }
      .frame-thumb { display: grid; place-items: center; width: 100%; height: 76px; overflow: hidden; border-radius: 8px; }
      .frame-name { margin-top: 3px; font-size: 11px; font-weight: 800; line-height: 1.3; }
      .frame-description { color: #98a6c5; font-size: 9px; line-height: 1.3; }
      .sample-korean { display: grid; gap: 3px; width: 31px; padding: 5px 4px; background: #fff; box-shadow: 0 2px 8px #0004; }
      .sample-korean i { height: 13px; background: linear-gradient(145deg,#777,#181818 54%,#c2c2c2); }
      .thumb-korean { background: #24252a; }
      .sample-retro { display: grid; grid-template-columns: 4px 1fr 4px; align-items: center; gap: 4px; width: 46px; height: 61px; padding: 7px 3px; background: #c77f48; border: 2px solid #f2d8aa; box-shadow: 0 2px 8px #0004; }
      .sample-retro i { height: 100%; background: repeating-linear-gradient(to bottom,#f1dfbc 0 4px,transparent 4px 9px); }
      .sample-retro b { height: 100%; background: linear-gradient(145deg,#d8ad78 15%,#7e4f3d 55%,#2b2526); }
      .thumb-retro { background: #583c31; }
      .sample-magazine { position: relative; display: grid; align-content: space-between; width: 49px; height: 62px; padding: 6px 4px; color: #fff; background: #151518; text-align: left; box-shadow: 0 2px 8px #0005; }
      .sample-magazine b { font: 900 10px/ .92 Georgia,serif; }
      .sample-magazine i { height: 23px; background: linear-gradient(145deg,#e8c29e,#754d47 55%,#292638); }
      .thumb-magazine { background: #33343d; }
      .sample-y2k { position: relative; display: grid; align-content: space-between; width: 50px; height: 63px; padding: 6px; border: 3px solid #dbcdff; color: white; background: linear-gradient(145deg,#ba71fc,#4d6af3 55%,#49dce9); box-shadow: 0 2px 8px #0005; }
      .sample-y2k i { height: 28px; border: 2px solid #f2edff; background: linear-gradient(145deg,#c5b5eb,#6257a1); }
      .sample-y2k b { position: absolute; right: 5px; top: 9px; font-size: 9px; }
      .sample-y2k strong { font: 800 7px Arial,sans-serif; }
      .thumb-y2k { background: #332659; }
      .sample-postcard { position: relative; display: grid; align-content: space-between; width: 60px; height: 48px; padding: 5px; border: 2px solid #b29570; color: #493d32; background: #ead8b4; text-align: left; }
      .sample-postcard b { font: 700 6px Georgia,serif; }
      .sample-postcard i { height: 20px; background: linear-gradient(145deg,#86a9a3,#e2a877 60%,#49636f); }
      .sample-postcard strong { position: absolute; top: 4px; right: 4px; font-size: 8px; }
      .thumb-postcard { background: #524739; }
      .sample-none { display: grid; place-items: center; width: 100%; height: 100%; background: linear-gradient(145deg,#151f36,#0a1020); }
      .sample-none i { width: 44px; height: 58px; background: linear-gradient(145deg,#8b9eb2,#536d72 50%,#e5b18a); box-shadow: 0 3px 9px #0005; }
      .thumb-none { background: #0b1223; }
      .selected-frame-preview { display: flex; align-items: center; gap: 13px; margin: 16px 0; padding: 11px; border: 1px solid rgba(161,179,225,.14); border-radius: 14px; background: rgba(11,18,35,.62); }
      .frame-sample-large { display: grid; place-items: center; flex: 0 0 68px; width: 68px; height: 76px; overflow: hidden; border: 1px solid rgba(161,179,225,.14); border-radius: 8px; }
      .selected-frame-preview strong { display: block; margin: 1px 0; font-size: 13px; }
      .selected-frame-preview p { margin: 0; color: #98a6c5; font-size: 10px; line-height: 1.45; }
      .booth-open { margin-top: 3px; }
      .live-preview-wrap { margin-top: 18px; }
      .live-frame { position: relative; width: min(100%,440px); margin: 0 auto; }
      .booth-video { display: block; width: 100%; max-width: none; height: auto; margin: 0; border: 0; border-radius: 0; background: #080d18; }
      .live-none { overflow: hidden; border: 1px solid rgba(161,179,225,.2); border-radius: 14px; }
      .live-retro { padding: 12px 29px 10px; color: #593a2c; background: #c88a55; border: 3px solid #f1dfbc; box-shadow: inset 0 0 0 2px #74492f; text-align: center; }
      .live-retro:before,.live-retro:after { position: absolute; top: 0; bottom: 0; width: 17px; content: ''; background: repeating-linear-gradient(to bottom,#f4dfbb 0 10px,transparent 10px 22px); }
      .live-retro:before { left: 4px; } .live-retro:after { right: 4px; }
      .live-retro b,.live-retro i,.live-magazine b,.live-magazine i,.live-y2k b,.live-y2k i,.live-postcard b,.live-postcard strong,.live-postcard i { display: block; }
      .live-retro b { padding-bottom: 8px; font: 700 12px Georgia,serif; letter-spacing: 1px; }
      .live-retro i { padding-top: 8px; font: italic 13px Georgia,serif; }
      .live-magazine { padding: 12px; color: #f5eddf; background: #101012; }
      .live-magazine b { font: 900 23px Georgia,serif; }
      .live-magazine small { display: block; padding: 3px 0 9px; font-size: 8px; letter-spacing: 1px; }
      .live-magazine i { padding-top: 8px; font: 700 10px Arial,sans-serif; letter-spacing: 1px; }
      .live-y2k { padding: 11px; border: 4px solid #b99dff; color: #fff; background: linear-gradient(135deg,#b876f7,#4f65e8 55%,#52dfe3); text-align: center; }
      .live-y2k b { padding: 1px 0 8px; font-size: 12px; }
      .live-y2k i { padding-top: 9px; font: 700 11px Arial,sans-serif; }
      .live-postcard { padding: 12px 13px; border: 2px solid #a88a63; color: #493d32; background: #ead8b4; }
      .live-postcard b { font: 700 12px Georgia,serif; }
      .live-postcard strong { font: italic 17px Georgia,serif; }
      .live-postcard .live-stamp { position: absolute; z-index: 1; top: 9px; right: 12px; display: grid; place-items: center; width: 34px; height: 42px; border: 1px solid #9c644a; background: #f6eddb; color: #9c644a; }
      .live-postcard i { padding-top: 8px; font: italic 13px Georgia,serif; }
      .korean-live { width: min(100%,300px); margin: 0 auto; padding: 12px; border: 2px solid #181818; color: #151515; background: #fff; box-shadow: 0 10px 30px #0004; }
      .korean-live-heading { padding-bottom: 8px; font: 700 12px Arial,sans-serif; letter-spacing: 1px; text-align: center; }
      .korean-live-heading small { display: block; color: #666; font-size: 8px; letter-spacing: 1.3px; }
      .korean-live-slot { display: grid; place-items: center; width: 100%; aspect-ratio: 4 / 3; margin-bottom: 7px; overflow: hidden; border: 1px solid #222; background: #eee; color: #777; font: 700 14px Arial,sans-serif; }
      .korean-live-slot:last-of-type { margin-bottom: 0; }
      .korean-live-slot :global(img),.korean-live-slot :global(video) { display: block; width: 100%; height: 100%; max-width: none; margin: 0; border: 0; border-radius: 0; background: #eee; object-fit: contain; }
      .korean-live-footer { padding-top: 6px; font: 700 9px Arial,sans-serif; letter-spacing: 1px; text-align: center; }
      .capture-progress { margin: 10px 0 0; color: #aeb9d5; font-size: 11px; text-align: center; }
      .booth-actions { justify-content: center; }
      .final-preview { width: min(100%,440px); margin: 18px auto 0; }
      .final-preview img { max-height: 72vh; object-fit: contain; }
      .final-preview > .preview-label { display: block; margin-bottom: 8px; }
      @media (max-width: 520px) {
        .frame-gallery { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 7px; }
        .frame-option { padding: 7px; }
        .frame-thumb { height: 69px; }
        .live-frame { width: 100%; }
        .final-preview img { max-height: 65vh; }
      }
    `}</style>
  </div>;
}
