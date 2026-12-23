'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { reroll } from '../actions';

export default function Camera({ session }: { session: string }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream>();
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
    return () => stream?.getTracks().forEach(track => track.stop());
  }, [stream]);

  function open() {
    setErr('');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640 } })
      .then(setStream)
      .catch(() => setErr('Không mở được camera. Hãy cấp quyền truy cập camera trong trình duyệt.'));
  }

  function shoot() {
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
    setPhoto(canvas.toDataURL('image/jpeg', 0.8));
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

  return <div>
    {!stream && !photo && <button className="btn secondary" type="button" onClick={open}>📷 MỞ CAMERA</button>}
    {stream && !photo && <><video ref={video} autoPlay playsInline muted/><button className="btn pink" type="button" onClick={shoot}>CHỤP ẢNH</button></>}
    {photo && <div className="photo-preview"><img src={photo} alt="Ảnh vừa chụp"/><div className="actions">
      <button className="btn secondary" type="button" onClick={() => setPhoto('')} disabled={busy}>CHỤP LẠI</button>
      <button className="btn pink" type="button" onClick={confirm} disabled={busy}>{busy ? 'ĐANG LƯU ẢNH…' : 'XÁC NHẬN'}</button>
    </div></div>}
    {err && <p className="err" role="alert">{err}</p>}
  </div>;
}
