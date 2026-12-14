import React, { useEffect, useRef, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const W = 340;
const H = 480;
const PAD_W = 86;
const PAD_H = 12;

export default function PongGame({ mode, isHost, lastEvent, sendEvent }) {
  const canvasRef = useRef(null);
  const [arenaMode, setArenaMode] = useState('classic'); // classic | speed | chaos
  const [scores, setScores] = useState({ me: 0, opp: 0 });
  const [winner, setWinner] = useState(null);

  const stateRef = useRef({
    meX: W / 2,
    oppX: W / 2,
    ball: { x: W / 2, y: H / 2, vx: 3.4, vy: 4.2 },
    scores: { me: 0, opp: 0 },
    arenaMode: 'classic',
    winner: null
  });

  useEffect(() => {
    stateRef.current.arenaMode = arenaMode;
  }, [arenaMode]);

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    const st = stateRef.current;
    if (lastEvent.type === 'pong_pad') {
      st.oppX = W - lastEvent.x;
    } else if (lastEvent.type === 'pong_state' && !isHost) {
      st.ball.x = W - lastEvent.bx;
      st.ball.y = H - lastEvent.by;
      if (lastEvent.sOpp !== st.scores.me || lastEvent.sMe !== st.scores.opp) {
        st.scores = { me: lastEvent.sOpp, opp: lastEvent.sMe };
        setScores({ ...st.scores });
      }
    } else if (lastEvent.type === 'pong_reset') {
      resetMatch(false);
    }
  }, [lastEvent, mode, isHost]);

  const resetMatch = (broadcast = true) => {
    stateRef.current.ball = { x: W / 2, y: H / 2, vx: 3.4, vy: 4.2 };
    stateRef.current.scores = { me: 0, opp: 0 };
    stateRef.current.winner = null;
    setScores({ me: 0, opp: 0 });
    setWinner(null);
    if (broadcast && mode === 'online') sendEvent({ type: 'pong_reset' });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf;

    const resetBall = (dir) => {
      const spd = stateRef.current.arenaMode === 'speed' ? 5.2 : 4.0;
      stateRef.current.ball = {
        x: W / 2,
        y: H / 2,
        vx: (Math.random() > 0.5 ? 1 : -1) * 3.1,
        vy: dir * spd
      };
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = stateRef.current;

      if (!st.winner) {
        if (mode === 'ai') {
          st.oppX += (st.ball.x - st.oppX) * 0.1;
          st.oppX = Math.max(PAD_W / 2, Math.min(W - PAD_W / 2, st.oppX));
        }

        if (mode === 'ai' || isHost) {
          const b = st.ball;
          b.x += b.vx;
          b.y += b.vy;

          if (b.x < 8) { b.x = 8; b.vx = Math.abs(b.vx); soundEngine.sfx('hit'); }
          if (b.x > W - 8) { b.x = W - 8; b.vx = -Math.abs(b.vx); soundEngine.sfx('hit'); }

          // Chaos bumper in center
          if (st.arenaMode === 'chaos') {
            const dist = Math.hypot(b.x - W / 2, b.y - H / 2);
            if (dist < 24) {
              b.vx = -b.vx * 1.05;
              b.vy = -b.vy * 1.05;
            }
          }

          // My paddle (bottom)
          if (b.y > H - 34 && b.y < H - 18 && Math.abs(b.x - st.meX) < PAD_W / 2 + 8 && b.vy > 0) {
            const offset = (b.x - st.meX) / (PAD_W / 2);
            b.vy = -Math.min(11, Math.abs(b.vy) * 1.07);
            b.vx = offset * 6.2;
            hapticImpact('light');
            soundEngine.sfx('hit');
          }

          // Opponent paddle (top)
          if (b.y < 34 && b.y > 18 && Math.abs(b.x - st.oppX) < PAD_W / 2 + 8 && b.vy < 0) {
            const offset = (b.x - st.oppX) / (PAD_W / 2);
            b.vy = Math.min(11, Math.abs(b.vy) * 1.07);
            b.vx = offset * 6.2;
            soundEngine.sfx('hit');
          }

          if (b.y < 0) {
            st.scores.me += 1;
            setScores({ ...st.scores });
            hapticNotification('success');
            soundEngine.sfx('goal');
            if (st.scores.me >= 7) { st.winner = 'Вы победили!'; setWinner(st.winner); }
            else resetBall(1);
          } else if (b.y > H) {
            st.scores.opp += 1;
            setScores({ ...st.scores });
            hapticNotification('error');
            soundEngine.sfx('goal');
            if (st.scores.opp >= 7) { st.winner = 'Соперник победил'; setWinner(st.winner); }
            else resetBall(-1);
          }

          if (mode === 'online' && isHost) {
            sendEvent({ type: 'pong_state', bx: b.x, by: b.y, sMe: st.scores.me, sOpp: st.scores.opp }, 33);
          }
        }
      }

      // Draw
      ctx.fillStyle = '#050711';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (st.arenaMode === 'chaos') {
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, 16, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(st.oppX - PAD_W / 2, 20, PAD_W, PAD_H);

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(st.meX - PAD_W / 2, H - 32, PAD_W, PAD_H);

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(st.ball.x, st.ball.y, 8, 0, Math.PI * 2);
      ctx.fill();
    };

    loop();
    return () => cancelAnimationFrame(raf);
  }, [mode, isHost]);

  const movePaddle = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(PAD_W / 2, Math.min(W - PAD_W / 2, ((e.clientX - rect.left) / rect.width) * W));
    stateRef.current.meX = x;
    if (mode === 'online') sendEvent({ type: 'pong_pad', x }, 30);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div className="pill-row">
        {[
          { id: 'classic', label: 'Классика' },
          { id: 'speed', label: 'Турбо' },
          { id: 'chaos', label: 'Хаос-бампер' }
        ].map((m) => (
          <button
            key={m.id}
            className={`pill-btn ${arenaMode === m.id ? 'active' : ''}`}
            onClick={() => setArenaMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 24, fontSize: 14, fontWeight: 700 }}>
        <span style={{ color: '#f59e0b' }}>Вы: {scores.me}</span>
        <span style={{ color: 'var(--muted)' }}>до 7</span>
        <span style={{ color: '#38bdf8' }}>Соперник: {scores.opp}</span>
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="game-canvas"
        style={{ width: 'min(86vw, 330px)', height: 'auto' }}
        onPointerDown={movePaddle}
        onPointerMove={(e) => {
          if (e.buttons === 1 || e.pointerType === 'touch') movePaddle(e);
        }}
      />

      {winner && (
        <button className="primary-btn" style={{ maxWidth: 260 }} onClick={() => resetMatch(true)}>
          {winner} — Реванш
        </button>
      )}
    </div>
  );
}
