import React, { useEffect, useRef, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const W = 340;
const H = 520;
const BALL_R = 10;
const POCKET_R = 18;
const POCKETS = [
  { x: 14, y: 14 },
  { x: W - 14, y: 14 },
  { x: 12, y: H / 2 },
  { x: W - 12, y: H / 2 },
  { x: 14, y: H - 14 },
  { x: W - 14, y: H - 14 }
];

const BALL_COLORS = [
  '#f8fafc', // 0 cue
  '#facc15', '#2563eb', '#ef4444', '#7c3aed', '#f97316', '#16a34a', '#991b1b',
  '#111827', // 8 black
  '#fde047', '#60a5fa', '#f87171', '#a78bfa', '#fb923c', '#4ade80', '#dc2626'
];

function createRack() {
  const balls = [{ id: 0, x: W / 2, y: H - 115, vx: 0, vy: 0, potted: false }];
  const startY = 145;
  const rows = [
    [1],
    [2, 9],
    [3, 8, 10],
    [4, 11, 5, 12],
    [6, 13, 7, 14, 15]
  ];
  rows.forEach((row, rIdx) => {
    const y = startY - rIdx * (BALL_R * 1.85);
    const startX = W / 2 - ((row.length - 1) * BALL_R * 2.1) / 2;
    row.forEach((id, cIdx) => {
      balls.push({
        id,
        x: startX + cIdx * BALL_R * 2.1,
        y,
        vx: 0,
        vy: 0,
        potted: false
      });
    });
  });
  return balls;
}

export default function EightBallPool({ mode, isHost, lastEvent, sendEvent }) {
  const canvasRef = useRef(null);
  const [turn, setTurn] = useState('me'); // 'me' | 'opp'
  const [status, setStatus] = useState('Ваш удар: потяните от белого шара');
  const [winner, setWinner] = useState(null);

  const stateRef = useRef({
    balls: createRack(),
    moving: false,
    aim: null, // { x, y }
    turn: 'me'
  });

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    if (lastEvent.type === 'pool_shot') {
      const cue = stateRef.current.balls[0];
      cue.potted = false;
      cue.x = lastEvent.cx;
      cue.y = lastEvent.cy;
      cue.vx = lastEvent.vx;
      cue.vy = lastEvent.vy;
      stateRef.current.moving = true;
    } else if (lastEvent.type === 'pool_sync' && !isHost) {
      stateRef.current.balls = lastEvent.balls;
      stateRef.current.turn = lastEvent.turn === 'me' ? 'opp' : 'me';
      setTurn(stateRef.current.turn);
    } else if (lastEvent.type === 'pool_reset') {
      resetRack(false);
    }
  }, [lastEvent, mode, isHost]);

  const resetRack = (broadcast = true) => {
    stateRef.current = {
      balls: createRack(),
      moving: false,
      aim: null,
      turn: isHost || mode === 'ai' ? 'me' : 'opp'
    };
    setTurn(stateRef.current.turn);
    setWinner(null);
    setStatus(stateRef.current.turn === 'me' ? 'Ваш удар: потяните от белого шара' : 'Ход соперника...');
    if (broadcast && mode === 'online') sendEvent({ type: 'pool_reset' });
  };

  // AI turn trigger
  useEffect(() => {
    if (mode !== 'ai' || turn !== 'opp' || winner) return;
    const t = setTimeout(() => {
      const st = stateRef.current;
      const cue = st.balls[0];
      const targets = st.balls.filter((b) => b.id !== 0 && !b.potted);
      if (!targets.length) return;
      const target = targets[Math.floor(Math.random() * targets.length)];
      const dx = target.x - cue.x;
      const dy = target.y - cue.y;
      const d = Math.hypot(dx, dy) || 1;
      cue.vx = (dx / d) * 11;
      cue.vy = (dy / d) * 11;
      st.moving = true;
    }, 850);
    return () => clearTimeout(t);
  }, [mode, turn, winner]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf;

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = stateRef.current;
      let anyMoving = false;

      if (st.moving) {
        const balls = st.balls;
        for (const b of balls) {
          if (b.potted) continue;
          b.x += b.vx;
          b.y += b.vy;
          b.vx *= 0.985;
          b.vy *= 0.985;
          if (Math.hypot(b.vx, b.vy) < 0.08) {
            b.vx = 0;
            b.vy = 0;
          } else {
            anyMoving = true;
          }

          if (b.x < 18 + BALL_R) { b.x = 18 + BALL_R; b.vx = Math.abs(b.vx) * 0.85; }
          if (b.x > W - 18 - BALL_R) { b.x = W - 18 - BALL_R; b.vx = -Math.abs(b.vx) * 0.85; }
          if (b.y < 18 + BALL_R) { b.y = 18 + BALL_R; b.vy = Math.abs(b.vy) * 0.85; }
          if (b.y > H - 18 - BALL_R) { b.y = H - 18 - BALL_R; b.vy = -Math.abs(b.vy) * 0.85; }

          for (const pk of POCKETS) {
            if (Math.hypot(b.x - pk.x, b.y - pk.y) < POCKET_R) {
              b.potted = true;
              b.vx = 0;
              b.vy = 0;
              soundEngine.sfx('goal');
              hapticImpact('medium');
              if (b.id === 8) {
                const remaining = balls.filter((x) => x.id !== 0 && x.id !== 8 && !x.potted).length;
                if (remaining > 0) {
                  setWinner(st.turn === 'me' ? 'Фол на чёрном шаре — победа соперника' : 'Соперник забил 8-ку раньше времени — Вы победили!');
                } else {
                  setWinner(st.turn === 'me' ? 'Вы забили 8-ку и победили!' : 'Соперник забил 8-ку');
                }
              }
            }
          }
        }

        // Elastic ball-to-ball collisions
        for (let i = 0; i < balls.length; i++) {
          for (let j = i + 1; j < balls.length; j++) {
            const a = balls[i];
            const b = balls[j];
            if (a.potted || b.potted) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist < BALL_R * 2 && dist > 0.001) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (BALL_R * 2 - dist) / 2;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;
              const dvx = a.vx - b.vx;
              const dvy = a.vy - b.vy;
              const dot = dvx * nx + dvy * ny;
              if (dot > 0) {
                a.vx -= dot * nx;
                a.vy -= dot * ny;
                b.vx += dot * nx;
                b.vy += dot * ny;
                soundEngine.sfx('hit');
              }
            }
          }
        }

        if (!anyMoving) {
          st.moving = false;
          const cue = st.balls[0];
          if (cue.potted) {
            cue.potted = false;
            cue.x = W / 2;
            cue.y = H - 115;
          }
          st.turn = st.turn === 'me' ? 'opp' : 'me';
          setTurn(st.turn);
          setStatus(st.turn === 'me' ? 'Ваш удар: потяните от белого шара' : 'Ход соперника...');
          if (mode === 'online' && isHost) {
            sendEvent({ type: 'pool_sync', balls: st.balls, turn: st.turn });
          }
        }
      }

      // Draw Table
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(14, 14, W - 28, H - 28);

      // Pockets
      ctx.fillStyle = '#020617';
      for (const pk of POCKETS) {
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, POCKET_R, 0, Math.PI * 2);
        ctx.fill();
      }

      // Aim line
      const cue = st.balls[0];
      if (st.aim && !st.moving && st.turn === 'me') {
        const dx = cue.x - st.aim.x;
        const dy = cue.y - st.aim.y;
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cue.x, cue.y);
        ctx.lineTo(cue.x + dx * 2.2, cue.y + dy * 2.2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Balls
      for (const b of st.balls) {
        if (b.potted) continue;
        ctx.fillStyle = BALL_COLORS[b.id] || '#fff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        if (b.id > 8) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_R * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
        if (b.id > 0) {
          ctx.fillStyle = b.id > 8 ? '#000' : '#fff';
          ctx.font = 'bold 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(b.id), b.x, b.y + 0.5);
        }
      }
    };

    loop();
    return () => cancelAnimationFrame(raf);
  }, [mode, isHost]);

  const getCoords = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H
    };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ fontSize: 12, color: turn === 'me' ? '#34d399' : '#fbbf24', fontWeight: 600 }}>
        {winner || status}
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="game-canvas"
        style={{ width: 'min(86vw, 340px)', height: 'auto' }}
        onPointerDown={(e) => {
          if (stateRef.current.moving || stateRef.current.turn !== 'me' || winner) return;
          stateRef.current.aim = getCoords(e);
        }}
        onPointerMove={(e) => {
          if (!stateRef.current.aim) return;
          stateRef.current.aim = getCoords(e);
        }}
        onPointerUp={() => {
          const st = stateRef.current;
          if (!st.aim || st.moving || st.turn !== 'me') return;
          const cue = st.balls[0];
          const dx = cue.x - st.aim.x;
          const dy = cue.y - st.aim.y;
          const dist = Math.hypot(dx, dy);
          st.aim = null;
          if (dist < 8) return;
          const power = Math.min(16, dist * 0.16);
          cue.vx = (dx / dist) * power;
          cue.vy = (dy / dist) * power;
          st.moving = true;
          hapticImpact('medium');
          if (mode === 'online') {
            sendEvent({ type: 'pool_shot', cx: cue.x, cy: cue.y, vx: cue.vx, vy: cue.vy });
          }
        }}
      />

      {winner && (
        <button className="primary-btn" style={{ maxWidth: 260 }} onClick={() => resetRack(true)}>
          Новая партия
        </button>
      )}
    </div>
  );
}
