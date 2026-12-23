'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { reroll } from '../actions';

type FrameId = 'none' | 'korean' | 'retro' | 'magazine' | 'y2k' | 'postcard';

const FRAMES: { id: FrameId; name: string; description: string }[] = [
  { id: 'none', name: 'Không khung', description: 'Ảnh gốc, không viền' },
  { id: 'korean', name: 'Korean Minimal', description: 'Khung một ảnh đen trắng' },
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

  const image = await loadPhoto(sources[0]);
  const scale = Math.min(1, 900 / image.naturalWidth, 700 / image.naturalHeight);
  const photoWidth = Math.max(1, Math.round(image.naturalWidth * scale));
  const photoHeight = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Không thể tạo ảnh khung. Vui lòng thử lại.');

  if (frame === 'korean') {
    const padding = 28;
    const header = 96;
    const footer = 96;
    canvas.width = photoWidth + padding * 2;
    canvas.height = header + photoHeight + footer + padding;
    context.fillStyle = '#f8f7f4';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#252321';
    context.lineWidth = 2;
    context.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    context.fillStyle = '#252321';
    context.textAlign = 'left';
    context.font = '700 10px Arial, sans-serif';
    context.fillText('SEOUL', padding, 32);
    context.textAlign = 'right';
    context.fillText('PHOTO BOOTH · 01', canvas.width - padding, 32);
    context.textAlign = 'center';
    context.fillStyle = '#111';
    context.font = '700 24px Georgia, serif';
    context.fillText('LITTLE MOMENTS', canvas.width / 2, 68);
    context.fillStyle = '#686868';
    context.font = '10px Arial, sans-serif';
    context.fillText('A PORTRAIT TO REMEMBER', canvas.width / 2, 84);
    context.fillStyle = '#ededed';
    context.fillRect(padding, header, photoWidth, photoHeight);
    drawContain(context, image, padding, header, photoWidth, photoHeight);
    context.strokeStyle = '#222';
    context.lineWidth = 1;
    context.strokeRect(padding, header, photoWidth, photoHeight);

    context.fillStyle = '#161616';
    context.font = '700 12px Arial, sans-serif';
    context.fillText('YOUR DAY, YOUR STORY', canvas.width / 2, canvas.height - 50);
    context.fillStyle = '#777';
    context.font = '11px Arial, sans-serif';
    context.fillText(new Intl.DateTimeFormat('vi-VN').format(new Date()), canvas.width / 2, canvas.height - 29);
  } else if (frame === 'retro') {
    const side = 62;
    const top = 104;
    const bottom = 122;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    const film = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    film.addColorStop(0, '#e6ad6b');
    film.addColorStop(0.5, '#bd7044');
    film.addColorStop(1, '#8d4e39');
    context.fillStyle = film;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#f3e5c9';
    context.fillRect(side, top, photoWidth, photoHeight);
    drawContain(context, image, side, top, photoWidth, photoHeight);
    context.strokeStyle = '#f8dfb6';
    context.lineWidth = 2;
    context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    for (let y = 18; y < canvas.height - 10; y += 31) {
      context.fillStyle = '#f4dfbb';
      context.fillRect(20, y, 21, 13);
      context.fillRect(canvas.width - 41, y, 21, 13);
    }
    context.fillStyle = '#633f2e';
    context.font = '700 10px Arial, sans-serif';
    context.textAlign = 'left';
    context.fillText('ROLL Nº 08', side, 31);
    context.textAlign = 'right';
    context.fillText('ANALOG CLUB', canvas.width - side, 31);
    context.textAlign = 'center';
    context.fillStyle = '#fff1d5';
    context.font = '700 21px Georgia, serif';
    context.fillText('ANALOG MEMORIES', canvas.width / 2, 71);
    context.fillStyle = '#573625';
    context.font = 'italic 21px Georgia, serif';
    context.fillText('take it slow', canvas.width / 2, canvas.height - 52);
    context.font = '10px Arial, sans-serif';
    context.fillText(new Intl.DateTimeFormat('vi-VN').format(new Date()), canvas.width / 2, canvas.height - 29);
  } else if (frame === 'magazine') {
    const side = 38;
    const top = 178;
    const bottom = 142;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    context.fillStyle = '#101012';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#fa725e';
    context.fillRect(side, 19, 38, 4);
    context.fillStyle = '#f5eddf';
    context.textAlign = 'left';
    context.font = '700 12px Arial, sans-serif';
    context.fillText('THE EDIT  /  STYLE JOURNAL', side, 45);
    context.fillStyle = '#fff';
    context.font = `900 ${Math.max(37, Math.min(59, Math.round(photoWidth * 0.075)))}px Georgia, serif`;
    context.fillText('YOUR', side, 101);
    context.fillText('MOMENT', side, 154);
    context.fillStyle = '#fa725e';
    context.beginPath();
    context.arc(canvas.width - side - 31, 95, 28, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#171416';
    context.textAlign = 'center';
    context.font = '700 9px Arial, sans-serif';
    context.fillText('VOL.', canvas.width - side - 31, 92);
    context.font = '700 13px Arial, sans-serif';
    context.fillText('01', canvas.width - side - 31, 108);
    context.fillStyle = '#f5eddf';
    context.textAlign = 'left';
    context.font = '10px Arial, sans-serif';
    context.fillText('A COVER STORY, MADE BY YOU', side, 171);
    drawContain(context, image, side, top, photoWidth, photoHeight);
    context.fillStyle = '#f5eddf';
    context.fillRect(side, canvas.height - 112, 38, 3);
    context.textAlign = 'left';
    context.font = '700 16px Georgia, serif';
    context.fillText('STYLE IS A STATE OF MIND', side, canvas.height - 75);
    context.font = '10px Arial, sans-serif';
    context.fillText('PORTRAIT Nº 01  ·  ' + new Intl.DateTimeFormat('vi-VN').format(new Date()), side, canvas.height - 48);
    context.textAlign = 'right';
    context.font = 'italic 12px Georgia, serif';
    context.fillText('special edition', canvas.width - side, canvas.height - 48);
  } else if (frame === 'y2k') {
    const side = 42;
    const top = 112;
    const bottom = 118;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    const chrome = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    chrome.addColorStop(0, '#e8c8ff');
    chrome.addColorStop(0.22, '#8c6dff');
    chrome.addColorStop(0.52, '#e9f8ff');
    chrome.addColorStop(0.76, '#6b75e8');
    chrome.addColorStop(1, '#72eff0');
    context.fillStyle = chrome;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#fff';
    context.lineWidth = 3;
    context.strokeRect(9, 9, canvas.width - 18, canvas.height - 18);
    context.fillStyle = '#211c43';
    context.fillRect(20, 20, canvas.width - 40, canvas.height - 40);
    context.fillStyle = '#f4edff';
    context.beginPath();
    context.arc(30, 31, 4, 0, Math.PI * 2);
    context.arc(canvas.width - 30, canvas.height - 29, 4, 0, Math.PI * 2);
    context.fill();
    drawContain(context, image, side, top, photoWidth, photoHeight);
    context.strokeStyle = '#fff';
    context.lineWidth = 2;
    context.strokeRect(side - 1, top - 1, photoWidth + 2, photoHeight + 2);
    context.textAlign = 'center';
    context.fillStyle = '#f7f4ff';
    context.font = '800 11px Arial, sans-serif';
    context.fillText('✦  DIGITAL DREAMS  ✦', canvas.width / 2, 47);
    context.font = '700 24px Arial, sans-serif';
    context.fillText('DREAM IN COLOR', canvas.width / 2, canvas.height - 57);
    context.font = '9px Arial, sans-serif';
    context.fillText('Y2K  ·  ALWAYS ONLINE', canvas.width / 2, canvas.height - 37);
  } else {
    const side = 48;
    const top = 146;
    const bottom = 162;
    canvas.width = photoWidth + side * 2;
    canvas.height = photoHeight + top + bottom;
    const paper = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    paper.addColorStop(0, '#fbf1d9');
    paper.addColorStop(1, '#dfc69c');
    context.fillStyle = paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#92714f';
    context.lineWidth = 3;
    context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
    context.fillStyle = '#493d32';
    context.textAlign = 'left';
    context.font = '700 10px Arial, sans-serif';
    context.fillText('TRAVEL NOTES  /  Nº 01', side, 31);
    context.font = '700 23px Georgia, serif';
    context.fillText('Greetings from', side, 68);
    context.font = 'italic 28px Georgia, serif';
    context.fillText('somewhere lovely', side, 105);
    context.fillStyle = '#f7edda';
    context.fillRect(canvas.width - 111, 21, 62, 96);
    context.strokeStyle = '#9c644a';
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    context.strokeRect(canvas.width - 106, 26, 52, 86);
    context.setLineDash([]);
    context.strokeRect(canvas.width - 111, 21, 62, 96);
    context.textAlign = 'center';
    context.fillStyle = '#9c644a';
    context.font = '700 9px Arial, sans-serif';
    context.fillText('POSTCARD', canvas.width - 80, 48);
    context.font = '700 22px Georgia, serif';
    context.fillText('✦', canvas.width - 80, 78);
    context.font = '700 9px Arial, sans-serif';
    context.fillText('AIR MAIL', canvas.width - 80, 96);
    context.beginPath();
    context.arc(canvas.width - 80, 78, 22, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#9c644a';
    context.lineWidth = 1;
    for (let offset = 0; offset < 5; offset += 1) {
      context.beginPath();
      context.moveTo(canvas.width - 50, 43 + offset * 7);
      context.lineTo(canvas.width - 22, 43 + offset * 7);
      context.stroke();
    }
    context.fillStyle = '#f6eddb';
    context.fillRect(side - 8, top - 8, photoWidth + 16, photoHeight + 16);
    drawContain(context, image, side, top, photoWidth, photoHeight);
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
    context.font = '10px Arial, sans-serif';
    context.fillText('LOVE, FROM ' + new Intl.DateTimeFormat('vi-VN').format(new Date()), canvas.width - side, canvas.height - 24);
  }

  return encodeJpeg(canvas, 0.82);
}

function FrameSample({ frame }: { frame: FrameId }) {
  if (frame === 'korean') {
    return <div className="sample-korean"><i /></div>;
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

function LiveFrame({ frame, video }: { frame: FrameId; video: ReactNode }) {
  if (frame === 'none') return <div className="live-frame live-none">{video}</div>;
  if (frame === 'korean') {
    return <div className="live-frame live-korean"><b>LITTLE MOMENTS</b><small>SEOUL · PHOTO BOOTH</small>{video}<i>YOUR DAY, YOUR STORY</i></div>;
  }
  if (frame === 'retro') {
    return <div className="live-frame live-retro"><b>ANALOG MEMORIES</b>{video}<i>keep this moment</i></div>;
  }
  if (frame === 'magazine') {
    return <div className="live-frame live-magazine"><b>YOUR<br/>MOMENT</b><small>THE EDIT / STYLE JOURNAL</small>{video}<i>STYLE IS A STATE OF MIND</i></div>;
  }
  if (frame === 'y2k') {
    return <div className="live-frame live-y2k"><b>✦ DIGITAL DREAMS ✦</b>{video}<i>DREAM IN COLOR</i></div>;
  }
  return <div className="live-frame live-postcard"><b>Greetings from</b><strong>somewhere lovely</strong><span className="live-stamp">✦</span>{video}<i>wish you were here</i></div>;
}

export default function Camera({ session }: { session: string }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream>();
  const [frame, setFrame] = useState<FrameId>('korean');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream, frame]);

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
    setPhoto('');
    setErr('');
  }

  function retake() {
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
        <p>{selectedFrame.description}. Bạn có thể đổi khung trước khi chụp.</p>
      </div>
    </div>}

    {!stream && !photo && <button className="btn secondary booth-open" type="button" onClick={openCamera}>
      <span aria-hidden="true">📷</span> Mở camera
    </button>}

    {stream && !photo && <div className="live-preview-wrap">
      <LiveFrame frame={frame} video={videoElement}/>

      <div className="capture-progress" aria-live="polite">
        {selectedFrame.name}
      </div>
      <div className="pose-note" role="note">
        <span className="pose-note-icon" aria-hidden="true">✨</span>
        <p><strong>Sẵn sàng chưa?</strong> Tạo dáng thật xinh để lưu lại khoảnh khắc đáng yêu này nhé!</p>
      </div>
      <div className="actions booth-actions">
        <button className="btn pink" type="button" onClick={shoot} disabled={composing}>
          {composing ? 'ĐANG GHÉP ẢNH…' : 'CHỤP ẢNH'}
        </button>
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

    <style jsx global>{`
      .photobooth { width: 100%; }
      .booth-heading { margin-bottom: 17px; }
      .booth-heading h2 { margin: 3px 0; font-size: 20px; letter-spacing: -.5px; }
      .booth-heading p { margin: 0; color: #98a6c5; font-size: 12px; }
      .booth-kicker,.preview-label { color: #53e5e3; font-size: 9px; font-weight: 800; letter-spacing: 1.7px; }
      .frame-gallery { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 10px; }
      .frame-option { display: grid; justify-items: start; gap: 4px; min-width: 0; padding: 10px; border: 1px solid rgba(161,179,225,.18); border-radius: 15px; color: #f5f7ff; background: linear-gradient(155deg,rgba(24,34,59,.92),rgba(11,18,35,.84)); text-align: left; transition: border-color .18s, background .18s, transform .18s, box-shadow .18s; }
      .frame-option:hover:not(:disabled) { transform: translateY(-2px); border-color: #53e5e388; box-shadow: 0 9px 24px #02061266; }
      .frame-option.is-selected { border-color: #53e5e3; background: linear-gradient(145deg,#1c3348,#17213b); box-shadow: 0 0 0 1px #53e5e344,0 8px 25px #0003; }
      .frame-option:disabled { cursor: not-allowed; opacity: .6; }
      .frame-thumb { display: grid; place-items: center; width: 100%; height: 82px; overflow: hidden; border: 1px solid #ffffff12; border-radius: 10px; box-shadow: inset 0 1px #ffffff12; }
      .frame-name { margin-top: 3px; font-size: 11px; font-weight: 800; line-height: 1.3; }
      .frame-option.is-selected .frame-name::after { content: '  ✓'; color: #53e5e3; }
      .frame-description { color: #a6b2cd; font-size: 9px; line-height: 1.3; }
      .sample-korean { display: grid; place-items: center; width: 43px; height: 58px; padding: 4px; background: #fbfaf7; border: 2px solid #222; box-shadow: 0 4px 12px #0006; }
      .sample-korean i { display: block; width: 100%; height: 100%; background: linear-gradient(145deg,#777,#181818 54%,#c2c2c2); }
      .thumb-korean { background: #24252a; }
      .sample-retro { display: grid; grid-template-columns: 5px 1fr 5px; align-items: center; gap: 4px; width: 50px; height: 66px; padding: 6px 4px; background: linear-gradient(140deg,#e6ad6b,#bd7044 55%,#8d4e39); border: 2px solid #f2d8aa; box-shadow: 0 4px 12px #0006; }
      .sample-retro i { height: 100%; background: repeating-linear-gradient(to bottom,#f1dfbc 0 4px,transparent 4px 9px); }
      .sample-retro b { height: 100%; border: 1px solid #f4dfbb; background: linear-gradient(145deg,#d8ad78 15%,#7e4f3d 55%,#2b2526); }
      .thumb-retro { background: #583c31; }
      .sample-magazine { position: relative; display: grid; align-content: space-between; width: 52px; height: 66px; padding: 6px 5px; color: #fff; background: #151518; text-align: left; box-shadow: 0 4px 12px #0006; }
      .sample-magazine:before { position: absolute; top: 3px; left: 5px; width: 10px; height: 2px; background: #fa725e; content: ''; }
      .sample-magazine b { font: 900 10px/ .92 Georgia,serif; }
      .sample-magazine i { height: 23px; background: linear-gradient(145deg,#e8c29e,#754d47 55%,#292638); }
      .thumb-magazine { background: #33343d; }
      .sample-y2k { position: relative; display: grid; align-content: space-between; width: 54px; height: 66px; padding: 6px; border: 3px solid #dbcdff; color: white; background: linear-gradient(145deg,#e8c8ff,#8c6dff 30%,#e9f8ff 55%,#6b75e8 78%,#72eff0); box-shadow: 0 4px 12px #0006; }
      .sample-y2k i { height: 28px; border: 2px solid #f2edff; background: linear-gradient(145deg,#c5b5eb,#6257a1); }
      .sample-y2k b { position: absolute; right: 5px; top: 9px; font-size: 9px; }
      .sample-y2k strong { font: 800 7px Arial,sans-serif; }
      .thumb-y2k { background: #332659; }
      .sample-postcard { position: relative; display: grid; align-content: space-between; width: 62px; height: 51px; padding: 5px; border: 2px solid #b29570; color: #493d32; background: linear-gradient(140deg,#fbf1d9,#dfc69c); text-align: left; box-shadow: 0 4px 12px #0005; }
      .sample-postcard b { font: 700 6px Georgia,serif; }
      .sample-postcard i { height: 20px; border: 1px solid #fff; background: linear-gradient(145deg,#86a9a3,#e2a877 60%,#49636f); }
      .sample-postcard strong { position: absolute; top: 4px; right: 4px; display: grid; place-items: center; width: 13px; height: 16px; border: 1px dashed #9c644a; background: #f7edda; color: #9c644a; font-size: 8px; }
      .thumb-postcard { background: #524739; }
      .sample-none { display: grid; place-items: center; width: 100%; height: 100%; background: linear-gradient(145deg,#151f36,#0a1020); }
      .sample-none i { width: 44px; height: 58px; background: linear-gradient(145deg,#8b9eb2,#536d72 50%,#e5b18a); box-shadow: 0 3px 9px #0005; }
      .thumb-none { background: #0b1223; }
      .selected-frame-preview { display: flex; align-items: center; gap: 15px; margin: 17px 0; padding: 13px; border: 1px solid rgba(161,179,225,.18); border-radius: 15px; background: linear-gradient(120deg,rgba(20,31,54,.9),rgba(11,18,35,.72)); box-shadow: 0 8px 25px #0002; }
      .frame-sample-large { display: grid; place-items: center; flex: 0 0 78px; width: 78px; height: 86px; overflow: hidden; border: 1px solid rgba(161,179,225,.2); border-radius: 10px; background: linear-gradient(145deg,#202b46,#10182a); }
      .selected-frame-preview strong { display: block; margin: 1px 0; font-size: 13px; }
      .selected-frame-preview p { margin: 0; color: #98a6c5; font-size: 10px; line-height: 1.45; }
      .booth-open { margin-top: 3px; }
      .live-preview-wrap { margin-top: 18px; }
      .live-frame { position: relative; width: min(100%,440px); margin: 0 auto; }
      .booth-video { display: block; width: 100%; max-width: none; height: auto; margin: 0; border: 0; border-radius: 0; background: #080d18; }
      .live-none { overflow: hidden; border: 1px solid rgba(161,179,225,.2); border-radius: 14px; }
      .live-retro { padding: 15px 29px 12px; color: #593a2c; background: linear-gradient(140deg,#e6ad6b,#bd7044 55%,#8d4e39); border: 4px solid #f1dfbc; box-shadow: inset 0 0 0 2px #74492f,0 9px 25px #0004; text-align: center; }
      .live-retro:before,.live-retro:after { position: absolute; top: 0; bottom: 0; width: 17px; content: ''; background: repeating-linear-gradient(to bottom,#f4dfbb 0 10px,transparent 10px 22px); }
      .live-retro:before { left: 4px; } .live-retro:after { right: 4px; }
      .live-retro b,.live-retro i,.live-magazine b,.live-magazine i,.live-y2k b,.live-y2k i,.live-postcard b,.live-postcard strong,.live-postcard i { display: block; }
      .live-retro b { padding-bottom: 8px; color: #fff1d5; font: 700 16px Georgia,serif; letter-spacing: 1px; }
      .live-retro i { padding-top: 8px; color: #573625; font: italic 16px Georgia,serif; }
      .live-magazine { padding: 16px; border: 1px solid #f5eddf55; color: #f5eddf; background: linear-gradient(145deg,#19171a,#101012); box-shadow: 0 9px 25px #0004; }
      .live-magazine b { font: 900 29px/.98 Georgia,serif; letter-spacing: -.5px; }
      .live-magazine small { display: block; padding: 6px 0 11px; font-size: 9px; letter-spacing: 1.2px; }
      .live-magazine i { padding-top: 9px; color: #fa725e; font: 700 11px Arial,sans-serif; letter-spacing: 1px; }
      .live-y2k { padding: 15px; border: 5px solid transparent; color: #fff; background: linear-gradient(#211c43,#211c43) padding-box,linear-gradient(135deg,#e8c8ff,#8c6dff 30%,#e9f8ff 55%,#6b75e8 78%,#72eff0) border-box; box-shadow: 0 9px 25px #0004; text-align: center; }
      .live-y2k b { padding: 1px 0 10px; font-size: 13px; letter-spacing: 1px; }
      .live-y2k i { padding-top: 10px; font: 700 12px Arial,sans-serif; letter-spacing: 1px; }
      .live-postcard { padding: 14px; border: 3px double #a88a63; color: #493d32; background: linear-gradient(140deg,#fbf1d9,#dfc69c); box-shadow: 0 9px 25px #0003; }
      .live-postcard b { font: 700 12px Georgia,serif; }
      .live-postcard strong { font: italic 17px Georgia,serif; }
      .live-postcard .live-stamp { position: absolute; z-index: 1; top: 9px; right: 12px; display: grid; place-items: center; width: 34px; height: 42px; border: 1px solid #9c644a; background: #f6eddb; color: #9c644a; }
      .live-postcard i { padding-top: 8px; font: italic 13px Georgia,serif; }
      .live-korean { width: min(100%,440px); padding: 16px; border: 1px solid #fff; outline: 1px solid #252321; color: #151515; background: #f8f7f4; box-shadow: 0 10px 30px #0004; text-align: center; }
      .live-korean b,.live-korean i { display: block; }
      .live-korean b { font: 700 17px Georgia,serif; letter-spacing: 1px; }
      .live-korean small { display: block; padding: 4px 0 10px; color: #666; font: 9px Arial,sans-serif; letter-spacing: 1.3px; }
      .live-korean i { padding-top: 9px; font: 700 10px Arial,sans-serif; letter-spacing: 1.4px; }
      .capture-progress { margin: 10px 0 0; color: #aeb9d5; font-size: 11px; text-align: center; }
      .pose-note { display: flex; align-items: center; gap: 10px; width: min(100%,440px); margin: 12px auto 0; padding: 10px 13px; border: 1px solid #ff78b744; border-radius: 14px; color: #f5ddec; background: linear-gradient(110deg,#40233d99,#28254b99); }
      .pose-note-icon { display: grid; place-items: center; flex: 0 0 34px; width: 34px; height: 34px; border-radius: 11px; background: #ff78b71a; font-size: 18px; }
      .pose-note p { margin: 0; font-size: 11px; line-height: 1.5; }
      .pose-note strong { color: #ffb5d7; }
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
        .pose-note { padding: 9px 11px; }
      }
    `}</style>
  </div>;
}
