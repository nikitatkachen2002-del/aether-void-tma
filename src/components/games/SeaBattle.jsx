import React, { useEffect, useState } from 'react';
import { Plane } from 'lucide-react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

function createRandomFleet() {
  const board = Array.from({ length: 10 }, () => Array(10).fill(0));
  const ships = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];

  for (const len of ships) {
    let placed = false;
    let guard = 0;
    while (!placed && guard++ < 200) {
      const horiz = Math.random() > 0.5;
      const r = Math.floor(Math.random() * 10);
      const c = Math.floor(Math.random() * 10);
      if (horiz && c + len > 10) continue;
      if (!horiz && r + len > 10) continue;

      let ok = true;
      for (let i = 0; i < len; i++) {
        const rr = horiz ? r : r + i;
        const cc = horiz ? c + i : c;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = rr + dr;
            const nc = cc + dc;
            if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10 && board[nr][nc] === 1) ok = false;
          }
        }
      }
      if (ok) {
        for (let i = 0; i < len; i++) {
          board[horiz ? r : r + i][horiz ? c + i : c] = 1;
        }
        placed = true;
      }
    }
  }
  return board;
}

export default function SeaBattle({ mode, isHost, lastEvent, sendEvent }) {
  const [myBoard, setMyBoard] = useState(() => createRandomFleet()); // 0 empty, 1 ship, 2 miss, 3 hit
  const [oppKnown, setOppKnown] = useState(() => Array.from({ length: 10 }, () => Array(10).fill(0))); // 0 unknown, 2 miss, 3 hit
  const [aiBoard, setAiBoard] = useState(() => createRandomFleet());
  const [myTurn, setMyTurn] = useState(isHost || mode === 'ai');
  const [aviationUsed, setAviationUsed] = useState(false);
  const [aviationMode, setAviationMode] = useState(false);
  const [winner, setWinner] = useState(null);

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    if (lastEvent.type === 'sb_shot') {
      const cells = lastEvent.cells; // [{r, c}]
      const next = myBoard.map((row) => [...row]);
      const results = [];
      let anyHit = false;
      for (const { r, c } of cells) {
        if (next[r][c] === 1 || next[r][c] === 3) {
          next[r][c] = 3;
          results.push({ r, c, hit: true });
          anyHit = true;
        } else {
          if (next[r][c] === 0) next[r][c] = 2;
          results.push({ r, c, hit: false });
        }
      }
      setMyBoard(next);
      const lost = !next.some((row) => row.includes(1));
      sendEvent({ type: 'sb_result', results, anyHit, lost });
      if (lost) {
        setWinner('Ваш флот потоплен!');
        hapticNotification('error');
      } else if (!anyHit) {
        setMyTurn(true);
      }
    } else if (lastEvent.type === 'sb_result') {
      const nextKnown = oppKnown.map((row) => [...row]);
      for (const res of lastEvent.results) {
        nextKnown[res.r][res.c] = res.hit ? 3 : 2;
      }
      setOppKnown(nextKnown);
      if (lastEvent.lost) {
        setWinner('Вы потопили флот соперника!');
        hapticNotification('success');
        soundEngine.sfx('win');
      } else if (!lastEvent.anyHit) {
        setMyTurn(false);
      }
    } else if (lastEvent.type === 'sb_reset') {
      resetMatch(false);
    }
  }, [lastEvent, mode, myBoard, oppKnown]);

  const resetMatch = (broadcast = true) => {
    setMyBoard(createRandomFleet());
    setOppKnown(Array.from({ length: 10 }, () => Array(10).fill(0)));
    setAiBoard(createRandomFleet());
    setMyTurn(isHost || mode === 'ai');
    setAviationUsed(false);
    setAviationMode(false);
    setWinner(null);
    if (broadcast && mode === 'online') sendEvent({ type: 'sb_reset' });
  };

  // AI Turn
  useEffect(() => {
    if (mode !== 'ai' || myTurn || winner) return;
    const t = setTimeout(() => {
      const next = myBoard.map((row) => [...row]);
      const candidates = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 10; c++) {
          if (next[r][c] === 0 || next[r][c] === 1) candidates.push({ r, c });
        }
      }
      if (!candidates.length) return;
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const hit = next[pick.r][pick.c] === 1;
      next[pick.r][pick.c] = hit ? 3 : 2;
      setMyBoard(next);
      if (!next.some((row) => row.includes(1))) {
        setWinner('Бот потопил ваш флот');
      } else if (!hit) {
        setMyTurn(true);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [mode, myTurn, winner, myBoard]);

  const fireAt = (r, c) => {
    if (!myTurn || winner) return;
    const cells = aviationMode
      ? [
          { r, c },
          ...(r > 0 ? [{ r: r - 1, c }] : []),
          ...(r < 9 ? [{ r: r + 1, c }] : []),
          ...(c > 0 ? [{ r, c: c - 1 }] : []),
          ...(c < 9 ? [{ r, c: c + 1 }] : [])
        ]
      : [{ r, c }];

    if (aviationMode) {
      setAviationUsed(true);
      setAviationMode(false);
    }

    if (mode === 'online') {
      sendEvent({ type: 'sb_shot', cells });
      hapticImpact('medium');
      return;
    }

    // AI mode resolution
    const nextAi = aiBoard.map((row) => [...row]);
    const nextKnown = oppKnown.map((row) => [...row]);
    let anyHit = false;
    for (const pt of cells) {
      if (nextKnown[pt.r][pt.c] !== 0) continue;
      if (nextAi[pt.r][pt.c] === 1) {
        nextAi[pt.r][pt.c] = 3;
        nextKnown[pt.r][pt.c] = 3;
        anyHit = true;
      } else {
        nextAi[pt.r][pt.c] = 2;
        nextKnown[pt.r][pt.c] = 2;
      }
    }
    setAiBoard(nextAi);
    setOppKnown(nextKnown);
    soundEngine.sfx(anyHit ? 'goal' : 'hit');
    hapticImpact(anyHit ? 'heavy' : 'light');

    if (!nextAi.some((row) => row.includes(1))) {
      setWinner('Вы потопили флот противника!');
      soundEngine.sfx('win');
    } else if (!anyHit) {
      setMyTurn(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: winner ? '#34d399' : myTurn ? '#38bdf8' : '#fbbf24' }}>
        {winner || (myTurn ? (aviationMode ? '✈ Выберите цель для Авиаудара (крест 5 клеток)' : 'Ваш залп по вражескому полю') : 'Ход соперника...')}
      </div>

      {/* Enemy Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 26px)', gap: 2 }}>
        {oppKnown.flatMap((row, r) =>
          row.map((val, c) => (
            <button
              key={`e-${r}-${c}`}
              onClick={() => fireAt(r, c)}
              style={{
                width: 26,
                height: 26,
                borderRadius: 4,
                border: '1px solid rgba(56,189,248,0.25)',
                background: val === 3 ? '#ef4444' : val === 2 ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.8)',
                color: '#fff',
                fontSize: 11,
                cursor: 'pointer'
              }}
            >
              {val === 3 ? '✕' : val === 2 ? '•' : ''}
            </button>
          ))
        )}
      </div>

      {/* Mini My Fleet */}
      <div style={{ fontSize: 10, color: 'var(--muted)' }}>Ваш флот</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 14px)', gap: 1 }}>
        {myBoard.flatMap((row, r) =>
          row.map((val, c) => (
            <div
              key={`m-${r}-${c}`}
              style={{
                width: 14,
                height: 14,
                borderRadius: 2,
                background: val === 3 ? '#ef4444' : val === 1 ? '#38bdf8' : val === 2 ? '#475569' : 'rgba(255,255,255,0.06)'
              }}
            />
          ))
        )}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {!aviationUsed && !winner && (
          <button
            className={`pill-btn ${aviationMode ? 'active' : ''}`}
            onClick={() => setAviationMode((v) => !v)}
          >
            <Plane size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Авиаудар (1 раз)
          </button>
        )}
        <button className="secondary-btn" onClick={() => setMyBoard(createRandomFleet())}>
          Переставить флот
        </button>
        <button className="secondary-btn" onClick={() => resetMatch(true)}>
          Заново
        </button>
      </div>
    </div>
  );
}
