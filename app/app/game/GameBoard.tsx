"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishShipGame, playPotsRound, winGame } from "../actions";

type ShipStatus = "idle" | "running" | "won" | "lost";
type PotsStatus =
  | "idle"
  | "showing"
  | "shuffling"
  | "choosing"
  | "revealed"
  | "won"
  | "lost";
type ShuffleLanes = { upper: number; center: number; lower: number };
const SHUFFLE_STEPS = 6;
const SHUFFLE_LIFT_DURATION = 200;
const SHUFFLE_MOVE_DURATION = 650;
const SHUFFLE_PAUSE = 320;

export default function GameBoard({
  session,
  game,
  targetIndex,
  initialRoundWins,
  initialRoundLosses,
}: {
  session: string;
  game: string;
  targetIndex: number;
  initialRoundWins: number;
  initialRoundLosses: number;
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const keysRef = useRef({ left: false, right: false });
  const recordingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [lossRecorded, setLossRecorded] = useState(false);
  const [message, setMessage] = useState("");
  const [shipStatus, setShipStatus] = useState<ShipStatus>("idle");
  const [hud, setHud] = useState({ time: 60, hp: 40, lives: 5 });

  async function recordWin(choice: number) {
    if (recordingRef.current) return;
    recordingRef.current = true;
    setBusy(true);
    setMessage("Đang xác nhận chiến thắng...");
    const result = await winGame(session, choice);
    if (!result.ok) {
      recordingRef.current = false;
      setBusy(false);
      setMessage(result.message || "Chưa đúng. Hãy thử lại.");
      return;
    }
    router.replace(`/reward?session=${session}`);
  }

  async function recordLoss(reason: string) {
    setMessage('Đang xác nhận kết quả với máy chủ...');
    try {
      const result = await finishShipGame(session);
      setLossRecorded(result.ok);
      setMessage(result.ok
        ? reason
        : `Không thể xác nhận kết quả: ${result.message || 'Vui lòng tải lại và thử lại.'}`);
    } catch (error) {
      setMessage(`Không thể xác nhận kết quả: ${error instanceof Error ? error.message : 'Vui lòng thử lại.'}`);
    }
  }

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "a")
        keysRef.current.left = true;
      if (event.key === "ArrowRight" || event.key === "d")
        keysRef.current.right = true;
      if (["ArrowLeft", "ArrowRight", "a", "d"].includes(event.key))
        event.preventDefault();
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "a")
        keysRef.current.left = false;
      if (event.key === "ArrowRight" || event.key === "d")
        keysRef.current.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  function startShip() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setLossRecorded(false);
    cancelAnimationFrame(rafRef.current);
    setShipStatus("running");
    setMessage("Né thiên thạch và bắn hạ tàu boss trước khi hết giờ.");

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = 360 * scale;
    canvas.height = 480 * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    let status: ShipStatus = "running";
    let last = performance.now();
    let time = 60;
    let lives = 5;
    let shipX = 180;
    let shotTimer = 0;
    let rockTimer = 0.6;
    let bossShotTimer = 1.8;
    let safeTimer = 0;
    let bossHit = 0;
    let shake = 0;
    let endTimer = 0;
    let bossX = 180;
    let bossDir = 1;
    let bossHp = 40;
    const shots: { x: number; y: number }[] = [];
    const rocks: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      enemy?: boolean;
    }[] = [];
    const fx: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      color: string;
    }[] = [];
    const stars = Array.from({ length: 52 }, () => ({
      x: Math.random() * 360,
      y: Math.random() * 480,
      z: 0.7 + Math.random() * 1.8,
      r: 0.4 + Math.random() * 1.3,
    }));

    const boom = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 35 + Math.random() * 150;
        fx.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0.45 + Math.random() * 0.45,
          color,
        });
      }
    };

    const draw = (now: number) => {
      ctx.save();
      if (shake > 0)
        ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
      const sky = ctx.createLinearGradient(0, 0, 0, 480);
      sky.addColorStop(0, "#050817");
      sky.addColorStop(0.65, "#111a3b");
      sky.addColorStop(1, "#29103b");
      ctx.fillStyle = sky;
      ctx.fillRect(-10, -10, 380, 500);

      stars.forEach((star) => {
        ctx.globalAlpha = 0.35 + star.z * 0.25;
        ctx.fillStyle = "#dcecff";
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      shots.forEach((shot) => {
        ctx.shadowColor = "#67e8f9";
        ctx.shadowBlur = 12;
        ctx.fillStyle = "#eaffff";
        ctx.fillRect(shot.x - 2, shot.y - 9, 4, 18);
      });
      ctx.shadowBlur = 0;

      rocks.forEach((rock) => {
        ctx.save();
        ctx.translate(rock.x, rock.y);
        ctx.rotate(now / 900 + rock.r);
        ctx.fillStyle = rock.enemy ? "#ff5c93" : "#7d6b73";
        ctx.strokeStyle = rock.enemy ? "#ffd1dc" : "#c3adb1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          const angle = (i / 9) * Math.PI * 2;
          const radius = rock.r * (0.78 + (i % 3) * 0.12);
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      if (bossHp > 0) {
        ctx.save();
        ctx.translate(bossX, 72 + Math.sin(now / 260) * 4);
        ctx.shadowColor = bossHit > 0 ? "#fff" : "#fb7185";
        ctx.shadowBlur = bossHit > 0 ? 25 : 12;
        ctx.fillStyle = "#26344f";
        ctx.beginPath();
        ctx.moveTo(-58, -20);
        ctx.lineTo(-38, -38);
        ctx.lineTo(-10, -30);
        ctx.lineTo(0, -46);
        ctx.lineTo(10, -30);
        ctx.lineTo(38, -38);
        ctx.lineTo(58, -20);
        ctx.lineTo(42, 22);
        ctx.lineTo(0, 38);
        ctx.lineTo(-42, 22);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#afc3dc";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#fb4d79";
        ctx.beginPath();
        ctx.ellipse(0, 4, 20, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff0a8";
        ctx.beginPath();
        ctx.arc(0, 4, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = "#ffffff18";
      ctx.fillRect(12, 30, 336, 7);
      ctx.fillStyle = "#ff6688";
      ctx.fillRect(12, 30, (336 * Math.max(bossHp, 0)) / 40, 7);

      ctx.save();
      ctx.translate(shipX, 438);
      ctx.shadowColor = "#53e5e3";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#dffcff";
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(14, 15);
      ctx.lineTo(5, 10);
      ctx.lineTo(0, 19);
      ctx.lineTo(-5, 10);
      ctx.lineTo(-14, 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#55d9f4";
      ctx.fillRect(-4, -7, 8, 18);
      ctx.restore();

      ctx.globalCompositeOperation = "lighter";
      fx.forEach((p) => {
        if (p.life <= 0) return;
        ctx.globalAlpha = Math.max(Math.min(p.life, 1), 0);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        const radius = Math.max(0, 2 + p.life * 5);
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.restore();

      ctx.fillStyle = "#f4f7ff";
      ctx.font = "800 14px system-ui";
      ctx.fillText(`${Math.max(Math.ceil(time), 0)} GIÂY`, 12, 18);
      ctx.textAlign = "right";
      ctx.fillStyle = "#ff8ba3";
      ctx.fillText("♥".repeat(Math.max(lives, 0)), 348, 18);
      ctx.textAlign = "left";
    };

    const movePointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      shipX = Math.max(
        18,
        Math.min(342, ((event.clientX - rect.left) * 360) / rect.width),
      );
    };
    canvas.addEventListener("pointerdown", movePointer);
    canvas.addEventListener("pointermove", movePointer);

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      stars.forEach((star) => {
        star.y = (star.y + star.z * 42 * dt) % 480;
      });

      if (status === "running") {
        time -= dt;
        safeTimer -= dt;
        bossHit -= dt;
        shake -= dt;
        if (keysRef.current.left) shipX -= 300 * dt;
        if (keysRef.current.right) shipX += 300 * dt;
        shipX = Math.max(18, Math.min(342, shipX));

        shotTimer -= dt;
        if (shotTimer <= 0) {
          shots.push({ x: shipX, y: 414 });
          shotTimer = 0.22;
        }

        rockTimer -= dt;
        if (rockTimer <= 0) {
          rocks.push({
            x: 20 + Math.random() * 320,
            y: -20,
            vx: (Math.random() - 0.5) * 35,
            vy: 95 + Math.random() * 75,
            r: 10 + Math.random() * 8,
          });
          rockTimer = 0.75 + Math.random() * 0.7;
        }

        bossX += bossDir * 72 * dt;
        if (bossX > 292) bossDir = -1;
        if (bossX < 68) bossDir = 1;

        bossShotTimer -= dt;
        if (bossShotTimer <= 0) {
          rocks.push({
            x: bossX - 28,
            y: 108,
            vx: (shipX - bossX - 28) * 0.32,
            vy: 145,
            r: 6,
            enemy: true,
          });
          rocks.push({
            x: bossX,
            y: 108,
            vx: (shipX - bossX) * 0.32,
            vy: 155,
            r: 6,
            enemy: true,
          });
          rocks.push({
            x: bossX + 28,
            y: 108,
            vx: (shipX - bossX + 28) * 0.32,
            vy: 145,
            r: 6,
            enemy: true,
          });
          bossShotTimer = bossHp < 20 ? 1.25 : 1.8;
        }

        shots.forEach((shot) => (shot.y -= 500 * dt));
        if (bossHp > 0) {
          shots.forEach((shot) => {
            if (Math.abs(shot.x - bossX) < 43 && Math.abs(shot.y - 76) < 38) {
              const hitY = shot.y;
              shot.y = -100;
              bossHp--;
              bossHit = 0.08;
              boom(shot.x, hitY, "#ffd1e8", 5);
            }
          });
        }

        rocks.forEach((rock) => {
          rock.x += rock.vx * dt;
          rock.y += rock.vy * dt;
          shots.forEach((shot) => {
            if (
              !rock.enemy &&
              Math.hypot(rock.x - shot.x, rock.y - shot.y) < rock.r + 4
            ) {
              rock.y = 520;
              shot.y = -100;
              boom(rock.x, rock.y, "#ffc96b", 9);
            }
          });
          if (
            safeTimer <= 0 &&
            !rock.enemy &&
            Math.hypot(rock.x - shipX, rock.y - 438) < rock.r + 17
          ) {
            rock.y = 520;
            lives--;
            safeTimer = 1;
            shake = 0.35;
            boom(shipX, 438, "#ff7b87", 18);
          }
          if (
            rock.enemy &&
            safeTimer <= 0 &&
            Math.hypot(rock.x - shipX, rock.y - 438) < rock.r + 14
          ) {
            rock.y = 520;
            lives--;
            safeTimer = 1;
            shake = 0.35;
            boom(shipX, 438, "#ff7b87", 18);
          }
        });

        fx.forEach((p) => {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
        });
          fx.splice(0, fx.length, ...fx.filter((p) => p.life > 0));
        for (let i = fx.length - 1; i >= 0; i--)
          if (fx[i].life <= 0) fx.splice(i, 1);
        for (let i = rocks.length - 1; i >= 0; i--)
          if (rocks[i].y > 510 || rocks[i].y < -100) rocks.splice(i, 1);

        setHud({
          time: Math.max(Math.ceil(time), 0),
          hp: Math.max(bossHp, 0),
          lives: Math.max(lives, 0),
        });
        if (lives <= 0) {
          status = "lost";
          setShipStatus("lost");
          void recordLoss("Phi thuyền hỏng rồi. Hãy bắt đầu lại.");
        } else if (bossHp <= 0) {
          status = "won";
          endTimer = 0;
          setShipStatus("won");
          setMessage("Chiến thắng! Tàu boss đã bị hạ gục.");
          boom(bossX, 70, "#ffc96b", 60);
          void recordWin(-1);
        } else if (time <= 0) {
          status = "lost";
          setShipStatus("lost");
          void recordLoss("Hết giờ. Hãy bắt đầu lại và hạ boss nhanh hơn.");
        }
      } else if (status === "won") {
        endTimer += dt;
        fx.forEach((p) => {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
        });
      }

      draw(now);
      if (status !== "won" || endTimer < 2.5)
        rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  }

  if (game === "pots")
    return (
      <PotsGame
        session={session}
        targetIndex={targetIndex}
        initialWins={initialRoundWins}
        initialLosses={initialRoundLosses}
      />
    );

  return (
    <section className="game-panel ship-game">
      <div className="ship-hud">
        <span>
          <small>THỜI GIAN</small>
          <b>{hud.time}s</b>
        </span>
        <span>
          <small>BOSS</small>
          <b>{hud.hp}/40</b>
        </span>
        <span>
          <small>MẠNG</small>
          <b>{"♥".repeat(hud.lives)}</b>
        </span>
      </div>
      <p className="game-message" role="status">
        {message || "Dùng chuột, cảm ứng hoặc phím mũi tên để điều khiển."}
      </p>
      <canvas
        ref={canvasRef}
        className="ship-canvas"
        width={360}
        height={480}
        aria-label="Bàn chơi phi thuyền không gian"
        tabIndex={0}
      />
      <div className="game-actions">
        {shipStatus === "lost" && lossRecorded ? (
          <a className="btn pink" href={`/camera?session=${session}`}>
            CHỤP ẢNH CHƠI LẠI
          </a>
        ) : (
          <button
            type="button"
            className="btn pink"
            onClick={startShip}
            disabled={shipStatus === "running" || busy}
          >
            {shipStatus === "idle"
              ? "BẮT ĐẦU"
              : shipStatus === "won"
                ? "CHIẾN THẮNG"
                : "CHƠI LẠI"}
          </button>
        )}
      </div>
    </section>
  );
}

function PotsGame({
  session,
  targetIndex,
  initialWins,
  initialLosses,
}: {
  session: string;
  targetIndex: number;
  initialWins: number;
  initialLosses: number;
}) {
  const router = useRouter();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sequenceRef = useRef(0);
  const positionsRef = useRef([0, 1, 2]);
  const [status, setStatus] = useState<PotsStatus>("idle");
  const [cupsAtPosition, setCupsAtPosition] = useState([0, 1, 2]);
  const [shuffleLanes, setShuffleLanes] = useState<ShuffleLanes | null>(null);
  const [wins, setWins] = useState(initialWins);
  const [losses, setLosses] = useState(initialLosses);
  const [selectedCup, setSelectedCup] = useState<number | null>(null);
  const [selectedCorrectly, setSelectedCorrectly] = useState<boolean | null>(
    null,
  );
  const [message, setMessage] = useState(
    "Bắt đầu ván để ghi nhớ chiếc hũ có kho báu.",
  );

  function clearTimer() {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    sequenceRef.current++;
  }

  useEffect(() => () => clearTimer(), []);

  function startRound() {
    if (
      status === "showing" ||
      status === "shuffling" ||
      status === "choosing" ||
      wins >= 2 ||
      wins + losses >= 3
    )
      return;
    clearTimer();
    const sequence = sequenceRef.current;
    positionsRef.current = [0, 1, 2];
    setCupsAtPosition([0, 1, 2]);
    setShuffleLanes(null);
    setSelectedCup(null);
    setSelectedCorrectly(null);
    setStatus("showing");
    setMessage("Hãy ghi nhớ chiếc hũ đang có kho báu!");

    timerRef.current = setTimeout(() => {
      if (sequence !== sequenceRef.current) return;
      setStatus("shuffling");
      setMessage("Đang xáo trộn... hãy theo dõi chiếc hũ!");
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const liftDuration = reducedMotion ? 0 : SHUFFLE_LIFT_DURATION;
      const moveDuration = reducedMotion ? 0 : SHUFFLE_MOVE_DURATION;
      const pauseDuration = reducedMotion ? 100 : SHUFFLE_PAUSE;

      const swap = (step: number) => {
        if (sequence !== sequenceRef.current) return;
        if (step === SHUFFLE_STEPS) {
          timerRef.current = null;
          setStatus("choosing");
          setMessage("Xáo trộn xong! Chọn chiếc hũ chứa kho báu.");
          return;
        }

        const first = Math.floor(Math.random() * 3);
        let second = Math.floor(Math.random() * 2);
        if (second >= first) second++;
        const current = positionsRef.current;
        const upper = current[first];
        const lower = current[second];
        const center = current.find((cup) => cup !== upper && cup !== lower)!;
        setShuffleLanes({ upper, center, lower });
        timerRef.current = setTimeout(() => {
          if (sequence !== sequenceRef.current) return;
          const next = [...positionsRef.current];
          [next[first], next[second]] = [next[second], next[first]];
          positionsRef.current = next;
          setCupsAtPosition(next);
          timerRef.current = setTimeout(() => {
            if (sequence !== sequenceRef.current) return;
            setShuffleLanes(null);
            timerRef.current = setTimeout(() => {
              if (sequence !== sequenceRef.current) return;
              swap(step + 1);
            }, pauseDuration);
          }, moveDuration);
        }, liftDuration);
      };
      swap(0);
    }, 1200);
  }

  async function chooseCup(cup: number) {
    if (status !== "choosing") return;
    const correct = cup === targetIndex;
    setSelectedCup(cup);
    setSelectedCorrectly(correct);
    setStatus("revealed");
    setMessage(
      correct ? "Chọn đúng! ✨" : "Chưa đúng! Hãy thử vòng tiếp theo.",
    );

    if (correct) {
      const totalWins = wins + 1;
      setWins(totalWins);
    } else {
      const totalLosses = losses + 1;
      setLosses(totalLosses);
    }

    void playPotsRound(session, cup, wins + losses + 1).then((result) => {
      if (!result.ok) {
        setWins(wins);
        setLosses(losses);
        setSelectedCup(null);
        setSelectedCorrectly(null);
        setStatus("choosing");
        setMessage(
          result.message || "Không thể xác nhận lượt chơi với máy chủ.",
        );
        return;
      }
      if (result.correct && result.status === "won") {
        setStatus("won");
        setMessage("Chiến thắng! Hộp quà đang chờ bạn.");
        timerRef.current = setTimeout(
          () => router.replace(`/reward?session=${session}`),
          850,
        );
        return;
      }
      if (result.status === "rerolled") {
        setStatus("lost");
        setMessage("Hết 3 lượt. Chụp ảnh để bắt đầu lượt chơi mới.");
        return;
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setSelectedCup(null);
        setSelectedCorrectly(null);
        positionsRef.current = [0, 1, 2];
        setCupsAtPosition([0, 1, 2]);
        setShuffleLanes(null);
        setStatus("idle");
        setMessage(
          correct
            ? "Đoán đúng! Chuẩn bị vòng tiếp theo."
            : "Chưa đúng! Chuẩn bị vòng tiếp theo.",
        );
      }, 650);
    });
  }

  const active =
    status === "showing" || status === "shuffling" || status === "choosing";
  return (
    <section className="game-panel pot-game">
      <div className="game-statusbar">
        <span>
          VÁN <b>{Math.min(wins + losses + 1, 3)}/3</b>
        </span>
        <span className="win-chip">
          THẮNG <b>{wins}/2</b>
        </span>
        <span className="lose-chip">
          THUA <b>{losses}/2</b>
        </span>
      </div>
      <p className="game-message" role="status" aria-live="polite">
        {message}
      </p>
      <div
        className={`pot-stage ${status === "shuffling" ? "is-shuffling" : ""}`}
        aria-label="Ba chiếc hũ"
      >
        {[0, 1, 2].map((cup) => {
          const position = cupsAtPosition.indexOf(cup);
          const showingPrize = status === "showing" && cup === targetIndex;
          const picked = selectedCup === cup;
          const shuffleLane = shuffleLanes?.upper === cup
            ? " is-shuffle-upper"
            : shuffleLanes?.center === cup
              ? " is-shuffle-center"
              : shuffleLanes?.lower === cup
                ? " is-shuffle-lower"
                : "";
          return (
            <button
              type="button"
              key={cup}
              className={`pot-item${showingPrize ? " pot-target-show" : ""}${picked ? (selectedCorrectly === true ? " pot-win" : selectedCorrectly === false ? " pot-miss" : " pot-selected") : ""}${shuffleLane}`}
              style={{ left: `${position * 34}%` }}
              onClick={() => chooseCup(cup)}
              disabled={status !== "choosing"}
              aria-label={`Chọn hũ ${cup + 1}`}
            >
              <span className="pot-reward">
                {showingPrize ? "💎" : picked && selectedCorrectly ? "✨" : ""}
              </span>
              <span className="pot-art">
                <span className="pot-lid" />
                <span className="pot-body">
                  <i />
                </span>
              </span>
              <b>HŨ {cup + 1}</b>
            </button>
          );
        })}
      </div>
      <div className="game-actions">
        {status === "lost" ? (
          <a className="btn pink" href={`/camera?session=${session}`}>
            CHỤP ẢNH CHƠI LẠI
          </a>
        ) : (
          <button
            type="button"
            className="btn pink"
            onClick={startRound}
            disabled={active || status === "won"}
          >
            {wins + losses === 0 ? "BẮT ĐẦU" : "BẮT ĐẦU VÁN TIẾP"}
          </button>
        )}
      </div>
      <style jsx global>{`
        .pot-stage {
          position: relative;
          height: 246px;
          margin-top: 16px;
          overflow: hidden;
          border: 1px solid #536790;
          border-radius: 20px;
          background: radial-gradient(
            ellipse at 50% 10%,
            #344d89,
            #141c37 68%,
            #0c1225
          );
          box-shadow: inset 0 -24px 40px #05081788;
        }
        .pot-stage.is-shuffling {
          height: 260px;
        }
        .pot-stage:after {
          content: "";
          position: absolute;
          left: 5%;
          right: 5%;
          bottom: 21px;
          height: 1px;
          background: linear-gradient(
            90deg,
            transparent,
            #a6c7ff66,
            transparent
          );
          pointer-events: none;
        }
        .pot-stage .pot-item {
          position: absolute;
          top: 7px;
          bottom: auto;
          width: 30%;
          height: 226px;
          transition:
            left 0.65s cubic-bezier(0.22, 0.61, 0.36, 1),
            transform 0.22s,
            border-color 0.22s,
            box-shadow 0.22s;
          will-change: left;
        }
        .pot-stage.is-shuffling .pot-item {
          z-index: 1;
          border-color: transparent;
          background: transparent;
          box-shadow: none;
          overflow: visible;
        }
        .pot-stage.is-shuffling .pot-item b {
          visibility: hidden;
        }
        .pot-stage .pot-item.is-shuffle-upper,
        .pot-stage .pot-item.is-shuffle-center,
        .pot-stage .pot-item.is-shuffle-lower {
          z-index: 2;
        }
        .pot-stage .pot-item:disabled {
          opacity: 0.9;
        }
        .pot-stage .pot-selected {
          border-color: #ffe38a;
          box-shadow: 0 0 20px #ffc96b55;
          transform: translateY(-4px) scale(1.02);
        }
        .pot-stage .pot-item:not(:disabled):hover {
          transform: translateY(-5px);
          border-color: var(--cyan);
          box-shadow: 0 15px 28px #0006;
        }
        .pot-stage .pot-art {
          top: 57px;
          transition: transform 0.18s ease-in-out;
          transform-origin: top center;
        }
        .pot-stage .pot-item.is-shuffle-upper .pot-art {
          transform: translateX(-50%) translateY(-64px) scale(0.68);
        }
        .pot-stage .pot-item.is-shuffle-center .pot-art {
          transform: translateX(-50%) translateY(22px) scale(0.68);
        }
        .pot-stage .pot-item.is-shuffle-lower .pot-art {
          transform: translateX(-50%) translateY(108px) scale(0.68);
        }
        .pot-stage .pot-reward {
          top: 11px;
          animation: potTreasurePop 0.45s ease-out;
        }
        .pot-target-show {
          border-color: #ffe38a !important;
          box-shadow:
            0 0 26px #ffc96b77,
            inset 0 0 24px #ffc96b22 !important;
        }
        .pot-target-show .pot-body {
          box-shadow: 0 0 26px #51e5ffbb;
        }
        .pot-stage .pot-win {
          border-color: var(--green);
          box-shadow: 0 0 30px #5ce0a177;
        }
        .pot-stage .pot-miss {
          border-color: var(--danger);
          box-shadow: 0 0 26px #ff7b8766;
        }
        .pot-stage .pot-miss:after {
          top: 68px;
        }
        @keyframes potTreasurePop {
          from {
            opacity: 0;
            transform: translateY(12px) scale(0.6);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @media (max-width: 520px) {
          .pot-stage {
            height: 212px;
          }
          .pot-stage.is-shuffling {
            height: 270px;
          }
          .pot-stage .pot-item {
            top: 8px;
            height: 192px;
          }
          .pot-stage .pot-art {
            top: 42px;
            transform: translateX(-50%) scale(0.68);
            transform-origin: top center;
          }
          .pot-stage .pot-item.is-shuffle-upper .pot-art {
            transform: translateX(-50%) translateY(-50px) scale(0.68);
          }
          .pot-stage .pot-item.is-shuffle-center .pot-art {
            transform: translateX(-50%) translateY(36px) scale(0.68);
          }
          .pot-stage .pot-item.is-shuffle-lower .pot-art {
            transform: translateX(-50%) translateY(122px) scale(0.68);
          }
          .pot-stage .pot-item b {
            font-size: 10px;
            letter-spacing: 1px;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .pot-stage .pot-item {
            transition: none !important;
          }
          .pot-stage .pot-art {
            transition: none !important;
          }
          .pot-stage .pot-reward {
            animation: none !important;
          }
        }
      `}</style>
    </section>
  );
}
