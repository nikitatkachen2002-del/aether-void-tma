import React, { useEffect, useRef, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const W = 340;
const H = 440;

export default function CurveFever({ mode, isHost, lastEvent, sendEvent }) {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState('Поворачивай влево/вправо, подрезай соперника!');
  const [winner, setWinner] = useState(null);
  const steerRef = useRef(0); // -1 left, 0 straight, 1 right

  const stateRef = useRef({
    me: { x: 90, y: H / 2, angle: 0, speed: 2.2, alive: true, gapTimer: 0, boost: 0, trail: [] },
    opp: { x: W - 90, y: H / 2, angle: Math.PI, speed: 2.2, alive: true, gapTimer: 0, trail: [] },
    bonus: { x: W / 2, y: H / 2, type: 'speed', active: true },
    over: false
  });

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    const st = stateRef.current;
    if (lastEvent.type === 'curve_pos') {
      st.opp.x = lastEvent.x;
      st.opp.y = lastEvent.y;
      st.opp.angle = lastEvent.angle;
      st.opp.alive = lastEvent.alive;
      if (!lastEvent.gap && lastEvent.alive) {
        st.opp.trail.push({ x: lastEvent.x, y: lastEvent.y });
        if (st.opp.trail.length > 700) st.opp.trail.shift();
      }
      if (!lastEvent.alive && !st.over) {
        st.over = true;
        setWinner('Соперник врезался — Вы победили!');
        hapticNotification('success');
      }
    } else if (lastEvent.type === 'curve_reset') {
      resetMatch(false);
    }
  }, [lastEvent, mode]);

  const resetMatch = (broadcast = true) => {
    stateRef.current = {
      me: { x: 90, y: H / 2, angle: 0, speed: 2.2, alive: true, gapTimer: 0, boost: 0, trail: [] },
      opp: { x: W - 90, y: H / 2, angle: Math.PI, speed: 2.2, alive: true, gapTimer: 0, trail: [] },
      bonus: { x: W / 2, y: 80 + Math.random() * (H - 160), type: 'speed', active: true },
      over: false
    };
    setWinner(null);
    setStatus('Поворачивай влево/вправо, подрезай соперника!');
    if (broadcast && mode === 'online') sendEvent({ type: 'curve_reset' });
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.type === 'keydown') {
        if (e.key === 'ArrowLeft' || e.key === 'a') steerRef.current = -1;
        if (e.key === 'ArrowRight' || e.key === 'd') steerRef.current = 1;
      } else {
        steerRef.current = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf;

    const hitsTrail = (x, y, trail, skipLast = 0) => {
      const limit = trail.length - skipLast;
      for (let i = 0; i < limit; i++) {
        const pt = trail[i];
        if (Math.hypot(x - pt.x, y - pt.y) < 6) return true;
      }
      return false;
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = stateRef.current;

      if (!st.over) {
        const me = st.me;
        if (me.alive) {
          me.angle += steerRef.current * 0.065;
          const spd = me.boost > 0 ? 3.3 : me.speed;
          if (me.boost > 0) me.boost -= 1;

          me.x += Math.cos(me.angle) * spd;
          me.y += Math.sin(me.angle) * spd;

          me.gapTimer = (me.gapTimer + 1) % 140;
          const isGap = me.gapTimer > 124;

          if (!isGap) {
            me.trail.push({ x: me.x, y: me.y });
            if (me.trail.length > 700) me.trail.shift();
          }

          // Bonus pickup
          if (st.bonus.active && Math.hypot(me.x - st.bonus.x, me.y - st.bonus.y) < 15) {
            me.boost = 120;
            st.bonus.active = false;
            hapticImpact('medium');
            soundEngine.sfx('goal');
            setTimeout(() => {
              st.bonus = {
                x: 40 + Math.random() * (W - 80),
                y: 40 + Math.random() * (H - 80),
                type: 'speed',
                active: true
              };
            }, 3000);
          }

          // Collision check
          if (
            me.x < 5 || me.x > W - 5 || me.y < 5 || me.y > H - 5 ||
            hitsTrail(me.x, me.y, me.trail, 16) ||
            hitsTrail(me.x, me.y, st.opp.trail, 0)
          ) {
            me.alive = false;
            st.over = true;
            setWinner('Вы врезались!');
            hapticNotification('error');
          }

          if (mode === 'online') {
            sendEvent({ type: 'curve_pos', x: me.x, y: me.y, angle: me.angle, alive: me.alive, gap: isGap }, 35);
          }
        }

        if (mode === 'ai' && st.opp.alive) {
          const o = st.opp;
          // Simple obstacle avoidance AI
          const lookX = o.x + Math.cos(o.angle) * 26;
          const lookY = o.y + Math.sin(o.angle) * 26;
          if (
            lookX < 18 || lookX > W - 18 || lookY < 18 || lookY > H - 18 ||
            hitsTrail(lookX, lookY, st.me.trail, 0) ||
            hitsTrail(lookX, lookY, o.trail, 16)
          ) {
            o.angle += 0.14;
          } else {
            o.angle += (Math.random() - 0.5) * 0.08;
          }
          o.x += Math.cos(o.angle) * o.speed;
          o.y += Math.sin(o.angle) * o.speed;
          o.gapTimer = (o.gapTimer + 1) % 150;
          if (o.gapTimer <= 132) {
            o.trail.push({ x: o.x, y: o.y });
            if (o.trail.length > 700) o.trail.shift();
          }
          if (
            o.x < 5 || o.x > W - 5 || o.y < 5 || o.y > H - 5 ||
            hitsTrail(o.x, o.y, o.trail, 16) ||
            hitsTrail(o.x, o.y, st.me.trail, 0)
          ) {
            o.alive = false;
            st.over = true;
            setWinner('Соперник врезался — Вы победили!');
            hapticNotification('success');
          }
        }
      }

      // Draw Arena
      ctx.fillStyle = '#050711';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, W - 4, H - 4);

      if (st.bonus.active) {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(st.bonus.x, st.bonus.y, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      const drawTrail = (trail, color, head) => {
        ctx.fillStyle = color;
        for (let i = 0; i < trail.length; i++) {
          ctx.beginPath();
          ctx.arc(trail[i].x, trail[i].y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (head.alive) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(head.x, head.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      drawTrail(st.me.trail, '#e879f9', st.me);
      drawTrail(st.opp.trail, '#38bdf8', st.opp);
    };

    loop();
    return () => cancelAnimationFrame(raf);
  }, [mode, isHost]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ fontSize: 12, color: winner ? '#34d399' : 'var(--muted)' }}>
        {winner || status}
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="game-canvas"
        style={{ width: 'min(88vw, 340px)', height: 'auto' }}
      />

      <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 340 }}>
        <button
          className="primary-btn"
          onPointerDown={() => (steerRef.current = -1)}
          onPointerUp={() => (steerRef.current = 0)}
          onPointerLeave={() => (steerRef.current = 0)}
        >
          ◀ ВЛЕВО
        </button>
        <button
          className="primary-btn"
          onPointerDown={() => (steerRef.current = 1)}
          onPointerUp={() => (steerRef.current = 0)}
          onPointerLeave={() => (steerRef.current = 0)}
        >
          ВПРАВО ▶
        </button>
      </div>

      {winner && (
        <button className="secondary-btn" onClick={() => resetMatch(true)}>
          Новый раунд
        </button>
      )}
    </div>
  );
}
