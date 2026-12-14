import React, { useEffect, useRef, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const W = 340;
const H = 500;
const PLAYER_R = 16;
const BALL_R = 11;
const GOAL_W = 110;

export default function HaxBall({ mode, isHost, myPeerId, lastEvent, sendEvent }) {
  const canvasRef = useRef(null);
  const [scores, setScores] = useState({ red: 0, blue: 0 });
  const [winner, setWinner] = useState(null);

  const inputRef = useRef({ dx: 0, dy: 0, kick: false });
  const stateRef = useRef({
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    players: {
      me: { x: W / 2, y: H - 90, vx: 0, vy: 0, team: 'red' },
      opp: { x: W / 2, y: 90, vx: 0, vy: 0, team: 'blue' }
    },
    scores: { red: 0, blue: 0 },
    winner: null
  });

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    const st = stateRef.current;
    if (lastEvent.type === 'hax_input') {
      st.players.opp.x = W - lastEvent.x;
      st.players.opp.y = H - lastEvent.y;
      if (lastEvent.kick) {
        const d = Math.hypot(st.ball.x - st.players.opp.x, st.ball.y - st.players.opp.y);
        if (d < PLAYER_R + BALL_R + 14) {
          const nx = (st.ball.x - st.players.opp.x) / (d || 1);
          const ny = (st.ball.y - st.players.opp.y) / (d || 1);
          st.ball.vx = nx * 10;
          st.ball.vy = ny * 10;
        }
      }
    } else if (lastEvent.type === 'hax_state' && !isHost) {
      st.ball.x = W - lastEvent.bx;
      st.ball.y = H - lastEvent.by;
      if (lastEvent.sBlue !== st.scores.red || lastEvent.sRed !== st.scores.blue) {
        st.scores = { red: lastEvent.sBlue, blue: lastEvent.sRed };
        setScores({ ...st.scores });
      }
    } else if (lastEvent.type === 'hax_reset') {
      resetMatch(false);
    }
  }, [lastEvent, mode, isHost]);

  const resetMatch = (broadcast = true) => {
    stateRef.current = {
      ball: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
      players: {
        me: { x: W / 2, y: H - 90, vx: 0, vy: 0, team: 'red' },
        opp: { x: W / 2, y: 90, vx: 0, vy: 0, team: 'blue' }
      },
      scores: { red: 0, blue: 0 },
      winner: null
    };
    setScores({ red: 0, blue: 0 });
    setWinner(null);
    if (broadcast && mode === 'online') sendEvent({ type: 'hax_reset' });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf;

    const resetPositions = () => {
      const st = stateRef.current;
      st.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
      st.players.me.x = W / 2;
      st.players.me.y = H - 90;
      st.players.opp.x = W / 2;
      st.players.opp.y = 90;
    };

    const collideCircle = (p, b, rSum) => {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < rSum && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        b.x = p.x + nx * rSum;
        b.y = p.y + ny * rSum;
        b.vx = nx * 5.2 + p.vx * 0.6;
        b.vy = ny * 5.2 + p.vy * 0.6;
        soundEngine.sfx('hit');
      }
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = stateRef.current;

      if (!st.winner) {
        const me = st.players.me;
        me.vx = inputRef.current.dx * 3.8;
        me.vy = inputRef.current.dy * 3.8;
        me.x = Math.max(PLAYER_R, Math.min(W - PLAYER_R, me.x + me.vx));
        me.y = Math.max(PLAYER_R, Math.min(H - PLAYER_R, me.y + me.vy));

        if (inputRef.current.kick) {
          const d = Math.hypot(st.ball.x - me.x, st.ball.y - me.y);
          if (d < PLAYER_R + BALL_R + 14) {
            const nx = (st.ball.x - me.x) / (d || 1);
            const ny = (st.ball.y - me.y) / (d || 1);
            st.ball.vx = nx * 10.5;
            st.ball.vy = ny * 10.5;
            hapticImpact('medium');
            soundEngine.sfx('hit');
          }
          inputRef.current.kick = false;
        }

        if (mode === 'online') {
          sendEvent({ type: 'hax_input', x: me.x, y: me.y, kick: false }, 35);
        } else {
          // AI opponent
          const opp = st.players.opp;
          const tx = st.ball.x;
          const ty = Math.min(H / 2 + 40, st.ball.y - 18);
          opp.vx = Math.sign(tx - opp.x) * 2.5;
          opp.vy = Math.sign(ty - opp.y) * 2.5;
          opp.x = Math.max(PLAYER_R, Math.min(W - PLAYER_R, opp.x + opp.vx));
          opp.y = Math.max(PLAYER_R, Math.min(H - PLAYER_R, opp.y + opp.vy));
        }

        if (mode === 'ai' || isHost) {
          const b = st.ball;
          b.x += b.vx;
          b.y += b.vy;
          b.vx *= 0.985;
          b.vy *= 0.985;

          if (b.x - BALL_R < 10) { b.x = 10 + BALL_R; b.vx = Math.abs(b.vx); }
          if (b.x + BALL_R > W - 10) { b.x = W - 10 - BALL_R; b.vx = -Math.abs(b.vx); }

          const inGoal = b.x > (W - GOAL_W) / 2 && b.x < (W + GOAL_W) / 2;
          if (b.y - BALL_R < 10) {
            if (inGoal) {
              st.scores.red += 1;
              setScores({ ...st.scores });
              hapticNotification('success');
              soundEngine.sfx('goal');
              if (st.scores.red >= 5) { st.winner = 'Вы победили!'; setWinner(st.winner); }
              else resetPositions();
            } else { b.y = 10 + BALL_R; b.vy = Math.abs(b.vy); }
          }
          if (b.y + BALL_R > H - 10) {
            if (inGoal) {
              st.scores.blue += 1;
              setScores({ ...st.scores });
              hapticNotification('error');
              soundEngine.sfx('goal');
              if (st.scores.blue >= 5) { st.winner = 'Соперник победил'; setWinner(st.winner); }
              else resetPositions();
            } else { b.y = H - 10 - BALL_R; b.vy = -Math.abs(b.vy); }
          }

          collideCircle(st.players.me, b, PLAYER_R + BALL_R);
          collideCircle(st.players.opp, b, PLAYER_R + BALL_R);

          if (mode === 'online' && isHost) {
            sendEvent({ type: 'hax_state', bx: b.x, by: b.y, sRed: st.scores.red, sBlue: st.scores.blue }, 33);
          }
        }
      }

      // Draw Pitch
      ctx.fillStyle = '#065f46';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, W - 20, H - 20);
      ctx.beginPath();
      ctx.moveTo(10, H / 2);
      ctx.lineTo(W - 10, H / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 48, 0, Math.PI * 2);
      ctx.stroke();

      // Goals
      ctx.fillStyle = 'rgba(56,189,248,0.28)';
      ctx.fillRect((W - GOAL_W) / 2, 0, GOAL_W, 12);
      ctx.fillStyle = 'rgba(244,63,94,0.28)';
      ctx.fillRect((W - GOAL_W) / 2, H - 12, GOAL_W, 12);

      // Players
      const drawDisc = (p, color) => {
        ctx.fillStyle = color;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };
      drawDisc(st.players.opp, '#38bdf8');
      drawDisc(st.players.me, '#f43f5e');

      // Ball
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(st.ball.x, st.ball.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();
    };

    loop();
    return () => cancelAnimationFrame(raf);
  }, [mode, isHost, myPeerId]);

  const handleTouchSteer = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const tx = ((e.clientX - rect.left) / rect.width) * W;
    const ty = ((e.clientY - rect.top) / rect.height) * H;
    const me = stateRef.current.players.me;
    const dx = tx - me.x;
    const dy = ty - me.y;
    const d = Math.hypot(dx, dy) || 1;
    inputRef.current.dx = dx / d;
    inputRef.current.dy = dy / d;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ display: 'flex', gap: 20, fontSize: 15, fontWeight: 700 }}>
        <span style={{ color: '#f43f5e' }}>Красные (Вы): {scores.red}</span>
        <span style={{ color: '#38bdf8' }}>Синие: {scores.blue}</span>
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="game-canvas"
        style={{ width: 'min(84vw, 330px)', height: 'auto' }}
        onPointerDown={handleTouchSteer}
        onPointerMove={(e) => {
          if (e.buttons === 1 || e.pointerType === 'touch') handleTouchSteer(e);
        }}
        onPointerUp={() => {
          inputRef.current.dx = 0;
          inputRef.current.dy = 0;
        }}
      />

      <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 320 }}>
        <button
          className="primary-btn"
          onClick={() => {
            inputRef.current.kick = true;
            if (mode === 'online') {
              const me = stateRef.current.players.me;
              sendEvent({ type: 'hax_input', x: me.x, y: me.y, kick: true });
            }
          }}
        >
          ⚡ УДАР ПО МЯЧУ
        </button>
        {winner && (
          <button className="secondary-btn" onClick={() => resetMatch(true)}>
            Реванш
          </button>
        )}
      </div>
    </div>
  );
}
