import React, { useEffect, useRef, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const W = 340;
const H = 520;
const MALLET_R = 24;
const PUCK_R = 15;
const GOAL_W = 124;

export default function GlowHockey({ mode, isHost, lastEvent, sendEvent }) {
  const canvasRef = useRef(null);
  const [scores, setScores] = useState({ me: 0, opp: 0 });
  const [winner, setWinner] = useState(null);

  const stateRef = useRef({
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    me: { x: W / 2, y: H - 70, vx: 0, vy: 0 },
    opp: { x: W / 2, y: 70, vx: 0, vy: 0 },
    scores: { me: 0, opp: 0 },
    winner: null
  });

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    const st = stateRef.current;
    if (lastEvent.type === 'hockey_mallet') {
      // Mirror opponent coordinates vertically
      st.opp.x = W - lastEvent.x;
      st.opp.y = H - lastEvent.y;
    } else if (lastEvent.type === 'hockey_state' && !isHost) {
      st.puck.x = W - lastEvent.px;
      st.puck.y = H - lastEvent.py;
      st.puck.vx = -lastEvent.pvx;
      st.puck.vy = -lastEvent.pvy;
      if (lastEvent.sOpp !== st.scores.me || lastEvent.sMe !== st.scores.opp) {
        st.scores = { me: lastEvent.sOpp, opp: lastEvent.sMe };
        setScores({ ...st.scores });
        if (st.scores.me >= 7) {
          st.winner = 'Вы победили!';
          setWinner(st.winner);
        } else if (st.scores.opp >= 7) {
          st.winner = 'Соперник победил';
          setWinner(st.winner);
        }
      }
    } else if (lastEvent.type === 'hockey_reset') {
      resetMatch(false);
    }
  }, [lastEvent, mode, isHost]);

  const resetMatch = (broadcast = true) => {
    stateRef.current = {
      puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
      me: { x: W / 2, y: H - 70, vx: 0, vy: 0 },
      opp: { x: W / 2, y: 70, vx: 0, vy: 0 },
      scores: { me: 0, opp: 0 },
      winner: null
    };
    setScores({ me: 0, opp: 0 });
    setWinner(null);
    if (broadcast && mode === 'online') sendEvent({ type: 'hockey_reset' });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf;

    const resetPuck = (towardMe) => {
      const st = stateRef.current;
      st.puck.x = W / 2;
      st.puck.y = towardMe ? H / 2 + 40 : H / 2 - 40;
      st.puck.vx = 0;
      st.puck.vy = 0;
    };

    const collideMallet = (mallet, puck) => {
      const dx = puck.x - mallet.x;
      const dy = puck.y - mallet.y;
      const dist = Math.hypot(dx, dy);
      const minD = MALLET_R + PUCK_R;
      if (dist < minD && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        puck.x = mallet.x + nx * minD;
        puck.y = mallet.y + ny * minD;
        const speed = Math.min(13, Math.hypot(puck.vx, puck.vy) * 0.8 + Math.hypot(mallet.vx, mallet.vy) * 0.65 + 4.5);
        puck.vx = nx * speed;
        puck.vy = ny * speed;
        hapticImpact('light');
        soundEngine.sfx('hit');
      }
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = stateRef.current;

      if (!st.winner) {
        // AI Opponent when in AI mode
        if (mode === 'ai') {
          const targetX = st.puck.y < H / 2 ? st.puck.x : W / 2;
          const targetY = st.puck.y < H / 2 ? Math.max(40, Math.min(H / 2 - 30, st.puck.y - 10)) : 70;
          const prevOx = st.opp.x;
          const prevOy = st.opp.y;
          st.opp.x += (targetX - st.opp.x) * 0.11;
          st.opp.y += (targetY - st.opp.y) * 0.11;
          st.opp.vx = st.opp.x - prevOx;
          st.opp.vy = st.opp.y - prevOy;
        }

        if (mode === 'ai' || isHost) {
          const p = st.puck;
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.992;
          p.vy *= 0.992;

          // Side walls
          if (p.x - PUCK_R < 0) {
            p.x = PUCK_R;
            p.vx = Math.abs(p.vx);
          } else if (p.x + PUCK_R > W) {
            p.x = W - PUCK_R;
            p.vx = -Math.abs(p.vx);
          }

          const inGoalX = p.x > (W - GOAL_W) / 2 && p.x < (W + GOAL_W) / 2;
          // Top goal (Player scores)
          if (p.y - PUCK_R < 0) {
            if (inGoalX) {
              st.scores.me += 1;
              setScores({ ...st.scores });
              hapticNotification('success');
              soundEngine.sfx('goal');
              if (st.scores.me >= 7) {
                st.winner = 'Вы победили!';
                setWinner(st.winner);
              } else {
                resetPuck(false);
              }
            } else {
              p.y = PUCK_R;
              p.vy = Math.abs(p.vy);
            }
          }
          // Bottom goal (Opponent scores)
          if (p.y + PUCK_R > H) {
            if (inGoalX) {
              st.scores.opp += 1;
              setScores({ ...st.scores });
              hapticNotification('error');
              soundEngine.sfx('goal');
              if (st.scores.opp >= 7) {
                st.winner = 'Соперник победил';
                setWinner(st.winner);
              } else {
                resetPuck(true);
              }
            } else {
              p.y = H - PUCK_R;
              p.vy = -Math.abs(p.vy);
            }
          }

          collideMallet(st.me, p);
          collideMallet(st.opp, p);

          if (mode === 'online' && isHost) {
            sendEvent(
              {
                type: 'hockey_state',
                px: p.x,
                py: p.y,
                pvx: p.vx,
                pvy: p.vy,
                sMe: st.scores.me,
                sOpp: st.scores.opp
              },
              33
            );
          }
        }
      }

      // Render neon rink
      ctx.fillStyle = '#050814';
      ctx.fillRect(0, 0, W, H);

      // Center line & circle
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 54, 0, Math.PI * 2);
      ctx.stroke();

      // Goals
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect((W - GOAL_W) / 2, -2, GOAL_W, 12);
      ctx.strokeStyle = '#e879f9';
      ctx.strokeRect((W - GOAL_W) / 2, H - 10, GOAL_W, 12);

      // Opponent mallet
      ctx.shadowBlur = 16;
      ctx.shadowColor = '#38bdf8';
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(st.opp.x, st.opp.y, MALLET_R, 0, Math.PI * 2);
      ctx.fill();

      // My mallet
      ctx.shadowColor = '#e879f9';
      ctx.fillStyle = '#d946ef';
      ctx.beginPath();
      ctx.arc(st.me.x, st.me.y, MALLET_R, 0, Math.PI * 2);
      ctx.fill();

      // Puck
      ctx.shadowColor = '#fde047';
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(st.puck.x, st.puck.y, PUCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    };

    loop();
    return () => cancelAnimationFrame(raf);
  }, [mode, isHost]);

  const handleMove = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(MALLET_R, Math.min(W - MALLET_R, ((e.clientX - rect.left) / rect.width) * W));
    const y = Math.max(H / 2 + MALLET_R, Math.min(H - MALLET_R, ((e.clientY - rect.top) / rect.height) * H));
    const me = stateRef.current.me;
    me.vx = x - me.x;
    me.vy = y - me.y;
    me.x = x;
    me.y = y;
    if (mode === 'online') {
      sendEvent({ type: 'hockey_mallet', x, y }, 30);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ display: 'flex', gap: 24, fontSize: 15, fontWeight: 700 }}>
        <span style={{ color: '#e879f9' }}>Вы: {scores.me}</span>
        <span style={{ color: 'var(--muted)' }}>до 7</span>
        <span style={{ color: '#38bdf8' }}>Соперник: {scores.opp}</span>
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="game-canvas"
        style={{ width: 'min(88vw, 340px)', height: 'auto' }}
        onPointerDown={handleMove}
        onPointerMove={(e) => {
          if (e.buttons === 1 || e.pointerType === 'touch') handleMove(e);
        }}
      />

      {winner && (
        <button className="primary-btn" style={{ maxWidth: 260 }} onClick={() => resetMatch(true)}>
          {winner} — Сыграть ещё
        </button>
      )}
    </div>
  );
}
