import React, { useEffect, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const CATEGORIES = [
  { id: 'ones', name: 'Единицы (1)' },
  { id: 'twos', name: 'Двойки (2)' },
  { id: 'threes', name: 'Тройки (3)' },
  { id: 'fours', name: 'Четвёрки (4)' },
  { id: 'fives', name: 'Пятёрки (5)' },
  { id: 'sixes', name: 'Шестёрки (6)' },
  { id: 'threeKind', name: 'Сет (3 одинак.)' },
  { id: 'fourKind', name: 'Каре (4 одинак.)' },
  { id: 'fullHouse', name: 'Фулл-хаус (25)' },
  { id: 'smStraight', name: 'Мал. стрит (30)' },
  { id: 'lgStraight', name: 'Бол. стрит (40)' },
  { id: 'yahtzee', name: 'ЯЦЗЫ! (50)' },
  { id: 'chance', name: 'Шанс (Сумма)' }
];

function scoreCategory(catId, dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  let sum = 0;
  for (const d of dice) {
    counts[d] += 1;
    sum += d;
  }
  const uniq = new Set(dice);
  if (catId === 'ones') return counts[1] * 1;
  if (catId === 'twos') return counts[2] * 2;
  if (catId === 'threes') return counts[3] * 3;
  if (catId === 'fours') return counts[4] * 4;
  if (catId === 'fives') return counts[5] * 5;
  if (catId === 'sixes') return counts[6] * 6;
  if (catId === 'threeKind') return counts.some((c) => c >= 3) ? sum : 0;
  if (catId === 'fourKind') return counts.some((c) => c >= 4) ? sum : 0;
  if (catId === 'fullHouse') return counts.includes(3) && counts.includes(2) ? 25 : 0;
  if (catId === 'smStraight') {
    const s = [1, 2, 3, 4].every((n) => uniq.has(n)) || [2, 3, 4, 5].every((n) => uniq.has(n)) || [3, 4, 5, 6].every((n) => uniq.has(n));
    return s ? 30 : 0;
  }
  if (catId === 'lgStraight') {
    const s = [1, 2, 3, 4, 5].every((n) => uniq.has(n)) || [2, 3, 4, 5, 6].every((n) => uniq.has(n));
    return s ? 40 : 0;
  }
  if (catId === 'yahtzee') return counts.some((c) => c === 5) ? 50 : 0;
  if (catId === 'chance') return sum;
  return 0;
}

function calcTotal(sheet) {
  const upperIds = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
  const upper = upperIds.reduce((acc, id) => acc + (sheet[id] || 0), 0);
  const bonus = upper >= 63 ? 35 : 0;
  const total = Object.values(sheet).reduce((acc, v) => acc + v, 0) + bonus;
  return { upper, bonus, total };
}

export default function YahtzeeGame({ mode, lastEvent, sendEvent }) {
  const [dice, setDice] = useState([1, 2, 3, 4, 5]);
  const [held, setHeld] = useState([false, false, false, false, false]);
  const [rollsLeft, setRollsLeft] = useState(3);
  const [mySheet, setMySheet] = useState({});
  const [oppSheet, setOppSheet] = useState({});

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    if (lastEvent.type === 'yahtzee_sheet') {
      setOppSheet(lastEvent.sheet);
    } else if (lastEvent.type === 'yahtzee_reset') {
      resetMatch(false);
    }
  }, [lastEvent, mode]);

  const rollDice = () => {
    if (rollsLeft <= 0) return;
    const next = dice.map((d, i) => (held[i] ? d : Math.floor(Math.random() * 6) + 1));
    setDice(next);
    setRollsLeft((r) => r - 1);
    hapticImpact('medium');
    soundEngine.sfx('hit');
  };

  const toggleHold = (idx) => {
    if (rollsLeft === 3) return;
    setHeld((prev) => prev.map((v, i) => (i === idx ? !v : v)));
    hapticImpact('light');
  };

  const selectCategory = (catId) => {
    if (mySheet[catId] !== undefined || rollsLeft === 3) return;
    const pts = scoreCategory(catId, dice);
    const nextMy = { ...mySheet, [catId]: pts };
    setMySheet(nextMy);
    setHeld([false, false, false, false, false]);
    setRollsLeft(3);
    hapticNotification('success');
    soundEngine.sfx('goal');

    if (mode === 'online') {
      sendEvent({ type: 'yahtzee_sheet', sheet: nextMy });
    } else {
      // AI picks best category from a simulated roll
      const aiDice = Array.from({ length: 5 }, () => Math.floor(Math.random() * 6) + 1);
      const avail = CATEGORIES.filter((c) => oppSheet[c.id] === undefined);
      if (avail.length > 0) {
        let best = avail[0];
        let bestPts = -1;
        for (const c of avail) {
          const p = scoreCategory(c.id, aiDice);
          if (p > bestPts) { bestPts = p; best = c; }
        }
        setOppSheet((prev) => ({ ...prev, [best.id]: bestPts }));
      }
    }
  };

  const resetMatch = (broadcast = true) => {
    setMySheet({});
    setOppSheet({});
    setHeld([false, false, false, false, false]);
    setRollsLeft(3);
    if (broadcast && mode === 'online') sendEvent({ type: 'yahtzee_reset' });
  };

  const myStats = calcTotal(mySheet);
  const oppStats = calcTotal(oppSheet);
  const isFinished = Object.keys(mySheet).length === CATEGORIES.length;

  return (
    <div style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
        <span style={{ color: '#2dd4bf' }}>Вы: {myStats.total} (бонус +{myStats.bonus})</span>
        <span style={{ color: '#38bdf8' }}>Соперник: {oppStats.total}</span>
      </div>

      {/* 5 Dice */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
        {dice.map((d, i) => (
          <button
            key={i}
            onClick={() => toggleHold(i)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 10,
              border: held[i] ? '2px solid #2dd4bf' : '1px solid rgba(255,255,255,0.2)',
              background: held[i] ? 'rgba(45,212,191,0.22)' : '#f8fafc',
              color: held[i] ? '#fff' : '#0f172a',
              fontSize: 22,
              fontWeight: 800,
              cursor: 'pointer'
            }}
          >
            {d}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="primary-btn" onClick={rollDice} disabled={rollsLeft <= 0 || isFinished}>
          🎲 Бросить кости (осталось {rollsLeft})
        </button>
        <button className="secondary-btn" onClick={() => resetMatch(true)}>Заново</button>
      </div>

      {/* Scorecard */}
      <div style={{ maxHeight: 220, overflowY: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
        {CATEGORIES.map((c) => {
          const val = mySheet[c.id];
          const preview = val === undefined && rollsLeft < 3 ? scoreCategory(c.id, dice) : null;
          return (
            <button
              key={c.id}
              onClick={() => selectCategory(c.id)}
              disabled={val !== undefined || rollsLeft === 3}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: val !== undefined ? 'rgba(45,212,191,0.16)' : 'rgba(255,255,255,0.04)',
                color: '#fff',
                fontSize: 11,
                cursor: val !== undefined ? 'default' : 'pointer'
              }}
            >
              <span>{c.name}</span>
              <strong style={{ color: val !== undefined ? '#2dd4bf' : '#fbbf24' }}>
                {val !== undefined ? val : preview !== null ? `+${preview}` : '—'}
              </strong>
            </button>
          );
        })}
      </div>
    </div>
  );
}
