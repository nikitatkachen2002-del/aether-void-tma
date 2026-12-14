import React, { useEffect, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

function generateLottoCard() {
  // 3 rows x 9 cols, exactly 5 numbers per row
  const grid = Array.from({ length: 3 }, () => Array(9).fill(null));
  const usedColsPerRow = Array.from({ length: 3 }, () => {
    const cols = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5).slice(0, 5);
    return new Set(cols);
  });

  for (let c = 0; c < 9; c++) {
    const min = c === 0 ? 1 : c * 10;
    const max = c === 8 ? 90 : c * 10 + 9;
    const pool = [];
    for (let n = min; n <= max; n++) pool.push(n);
    pool.sort(() => Math.random() - 0.5);
    let idx = 0;
    for (let r = 0; r < 3; r++) {
      if (usedColsPerRow[r].has(c)) {
        grid[r][c] = pool[idx++];
      }
    }
  }
  return grid;
}

export default function RussianLotto({ mode, isHost, identity, lastEvent, sendEvent }) {
  const [gameType, setGameType] = useState('short'); // short (1 row) | long (all card)
  const [card, setCard] = useState(() => generateLottoCard());
  const [marked, setMarked] = useState(new Set());
  const [bag, setBag] = useState(() => Array.from({ length: 90 }, (_, i) => i + 1).sort(() => Math.random() - 0.5));
  const [drawn, setDrawn] = useState([]);
  const [running, setRunning] = useState(false);
  const [winner, setWinner] = useState(null);

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    if (lastEvent.type === 'lotto_draw') {
      setDrawn((prev) => (prev.includes(lastEvent.num) ? prev : [lastEvent.num, ...prev]));
    } else if (lastEvent.type === 'lotto_win') {
      setWinner(`Победил ${lastEvent.callsign}!`);
      setRunning(false);
      hapticNotification('warning');
    } else if (lastEvent.type === 'lotto_reset') {
      resetGame(false);
    }
  }, [lastEvent, mode]);

  useEffect(() => {
    if (!running || winner) return;
    if (mode === 'online' && !isHost) return;

    const timer = setInterval(() => {
      setBag((prevBag) => {
        if (prevBag.length === 0) {
          setRunning(false);
          return prevBag;
        }
        const [nextNum, ...rest] = prevBag;
        setDrawn((prevDrawn) => [nextNum, ...prevDrawn]);
        soundEngine.pulse(580, 0.08);
        if (mode === 'online') {
          sendEvent({ type: 'lotto_draw', num: nextNum });
        }
        return rest;
      });
    }, 2800);

    return () => clearInterval(timer);
  }, [running, winner, mode, isHost]);

  const resetGame = (broadcast = true) => {
    setCard(generateLottoCard());
    setMarked(new Set());
    setBag(Array.from({ length: 90 }, (_, i) => i + 1).sort(() => Math.random() - 0.5));
    setDrawn([]);
    setWinner(null);
    setRunning(false);
    if (broadcast && mode === 'online') sendEvent({ type: 'lotto_reset' });
  };

  const toggleCell = (num) => {
    if (!num || winner) return;
    if (!drawn.includes(num)) {
      hapticImpact('rigid');
      return;
    }
    const next = new Set(marked);
    if (next.has(num)) next.delete(num);
    else next.add(num);
    setMarked(next);
    hapticImpact('light');

    // Check win
    const rowComplete = card.some((row) =>
      row.filter(Boolean).every((n) => next.has(n))
    );
    const fullComplete = card.every((row) =>
      row.filter(Boolean).every((n) => next.has(n))
    );

    if ((gameType === 'short' && rowComplete) || (gameType === 'long' && fullComplete)) {
      setWinner(`Вы победили (${gameType === 'short' ? 'Короткая строка' : 'Вся карточка'})!`);
      setRunning(false);
      hapticNotification('success');
      soundEngine.sfx('win');
      if (mode === 'online') {
        sendEvent({ type: 'lotto_win', callsign: identity.callsign });
      }
    }
  };

  return (
    <div style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <div className="pill-row">
        <button
          className={`pill-btn ${gameType === 'short' ? 'active' : ''}`}
          onClick={() => setGameType('short')}
        >
          Короткая (1 строка)
        </button>
        <button
          className={`pill-btn ${gameType === 'long' ? 'active' : ''}`}
          onClick={() => setGameType('long')}
        >
          Длинная (вся карта)
        </button>
      </div>

      {/* Barrel Caller */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #f59e0b, #fbbf24)',
            color: '#000',
            fontWeight: 800,
            fontSize: 22,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 18px rgba(251, 191, 36, 0.5)'
          }}
        >
          {drawn[0] || '—'}
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
          <div>Выпало бочонков: {drawn.length} / 90</div>
          <div>Последние: {drawn.slice(1, 6).join(', ') || 'нет'}</div>
        </div>
      </div>

      {/* Lotto Card 3x9 */}
      <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 4, background: 'rgba(255,255,255,0.04)', padding: 8, borderRadius: 12, border: '1px solid var(--glass-border)' }}>
        {card.flatMap((row, rIdx) =>
          row.map((num, cIdx) => {
            const isMarked = num && marked.has(num);
            const isCalled = num && drawn.includes(num);
            return (
              <button
                key={`${rIdx}-${cIdx}`}
                onClick={() => toggleCell(num)}
                style={{
                  height: 36,
                  borderRadius: 6,
                  border: isCalled && !isMarked ? '1px solid #fbbf24' : '1px solid rgba(255,255,255,0.1)',
                  background: isMarked ? '#10b981' : num ? 'rgba(255,255,255,0.08)' : 'transparent',
                  color: isMarked ? '#000' : '#fff',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: num ? 'pointer' : 'default'
                }}
              >
                {num || ''}
              </button>
            );
          })
        )}
      </div>

      {winner && <div style={{ color: '#34d399', fontWeight: 700, fontSize: 14 }}>{winner}</div>}

      <div style={{ display: 'flex', gap: 8, width: '100%' }}>
        {(mode === 'ai' || isHost) && !winner && (
          <button className="primary-btn" onClick={() => setRunning((r) => !r)}>
            {running ? '⏸ Пауза бочонков' : '▶ Запустить бочонки'}
          </button>
        )}
        <button className="secondary-btn" onClick={() => resetGame(true)}>
          Новая карта
        </button>
      </div>
    </div>
  );
}
