import React, { useEffect, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [6, 7, 8, 9, 10, 11, 12, 13, 14]; // 11=В, 12=Д, 13=К, 14=Т

function rankLabel(r) {
  if (r === 11) return 'В';
  if (r === 12) return 'Д';
  if (r === 13) return 'К';
  if (r === 14) return 'Т';
  return String(r);
}

function createDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) deck.push({ s, r, id: `${r}${s}` });
  }
  return deck.sort(() => Math.random() - 0.5);
}

function canBeat(atk, def, trump) {
  if (def.s === atk.s) return def.r > atk.r;
  return def.s === trump && atk.s !== trump;
}

export default function DurakGame({ mode, isHost, lastEvent, sendEvent }) {
  const [variant, setVariant] = useState('podkidnoy'); // podkidnoy | perevodnoy
  const [state, setState] = useState(null);

  const initDeal = (broadcast = true) => {
    const deck = createDeck();
    const trumpCard = deck[deck.length - 1];
    const p1 = deck.splice(0, 6);
    const p2 = deck.splice(0, 6);
    const next = {
      deck,
      trump: trumpCard.s,
      trumpCard,
      myHand: p1,
      oppHand: p2,
      table: [], // [{ atk, def }]
      turn: 'me', // who is attacking
      winner: null
    };
    setState(next);
    if (broadcast && mode === 'online') {
      sendEvent({
        type: 'durak_init',
        deck: next.deck,
        trump: next.trump,
        trumpCard: next.trumpCard,
        myHand: next.oppHand,
        oppHand: next.myHand,
        turn: 'opp'
      });
    }
  };

  useEffect(() => {
    if (mode === 'ai' || isHost) initDeal(true);
  }, [mode, isHost]);

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    if (lastEvent.type === 'durak_init') {
      setState({
        deck: lastEvent.deck,
        trump: lastEvent.trump,
        trumpCard: lastEvent.trumpCard,
        myHand: lastEvent.myHand,
        oppHand: lastEvent.oppHand,
        table: [],
        turn: lastEvent.turn,
        winner: null
      });
    } else if (lastEvent.type === 'durak_sync') {
      setState((prev) => ({
        ...prev,
        deck: lastEvent.deck,
        myHand: lastEvent.oppHand,
        oppHand: lastEvent.myHand,
        table: lastEvent.table,
        turn: lastEvent.turn === 'me' ? 'opp' : 'me',
        winner: lastEvent.winner === 'me' ? 'Соперник победил' : lastEvent.winner === 'opp' ? 'Вы победили!' : null
      }));
    }
  }, [lastEvent, mode]);

  const syncOut = (next) => {
    if (mode === 'online') {
      sendEvent({
        type: 'durak_sync',
        deck: next.deck,
        myHand: next.myHand,
        oppHand: next.oppHand,
        table: next.table,
        turn: next.turn,
        winner: next.winner ? (next.winner.includes('Вы') ? 'me' : 'opp') : null
      });
    }
  };

  // AI Response
  useEffect(() => {
    if (mode !== 'ai' || !state || state.winner) return;
    const isAiDefending = state.turn === 'me' && state.table.some((p) => !p.def);
    const isAiAttacking = state.turn === 'opp' && state.table.length === 0;

    if (!isAiDefending && !isAiAttacking) return;

    const t = setTimeout(() => {
      const next = { ...state, myHand: [...state.myHand], oppHand: [...state.oppHand], table: state.table.map((p) => ({ ...p })), deck: [...state.deck] };

      if (isAiDefending) {
        const openIdx = next.table.findIndex((p) => !p.def);
        const atk = next.table[openIdx].atk;
        const idx = next.oppHand.findIndex((c) => canBeat(atk, c, next.trump));
        if (idx >= 0) {
          next.table[openIdx].def = next.oppHand.splice(idx, 1)[0];
        } else {
          // AI takes cards
          next.table.forEach((p) => {
            next.oppHand.push(p.atk);
            if (p.def) next.oppHand.push(p.def);
          });
          next.table = [];
          while (next.myHand.length < 6 && next.deck.length) next.myHand.push(next.deck.shift());
        }
      } else if (isAiAttacking) {
        if (next.oppHand.length > 0) {
          const card = next.oppHand.shift();
          next.table.push({ atk: card, def: null });
        }
      }

      if (next.deck.length === 0 && next.myHand.length === 0) next.winner = 'Вы победили!';
      else if (next.deck.length === 0 && next.oppHand.length === 0) next.winner = 'Бот победил';
      setState(next);
    }, 650);

    return () => clearTimeout(t);
  }, [mode, state]);

  if (!state) return <div style={{ color: 'var(--muted)' }}>Раздача карт...</div>;

  const playCard = (card) => {
    if (state.winner) return;
    const next = {
      ...state,
      myHand: state.myHand.filter((c) => c.id !== card.id),
      oppHand: [...state.oppHand],
      table: state.table.map((p) => ({ ...p })),
      deck: [...state.deck]
    };

    if (state.turn === 'me') {
      // Attacking or throwing in
      if (next.table.length > 0) {
        const ranksOnTable = new Set(next.table.flatMap((p) => [p.atk.r, p.def?.r].filter(Boolean)));
        if (!ranksOnTable.has(card.r)) return;
      }
      if (next.table.length >= 6) return;
      next.table.push({ atk: card, def: null });
    } else {
      // Defending or transferring (Переводной)
      const openIdx = next.table.findIndex((p) => !p.def);
      if (openIdx < 0) return;
      if (variant === 'perevodnoy' && next.table.every((p) => !p.def && p.atk.r === card.r)) {
        next.table.push({ atk: card, def: null });
        next.turn = 'me';
      } else if (canBeat(next.table[openIdx].atk, card, next.trump)) {
        next.table[openIdx].def = card;
      } else {
        return;
      }
    }

    hapticImpact('light');
    soundEngine.sfx('hit');
    if (next.deck.length === 0 && next.myHand.length === 0) next.winner = 'Вы победили!';
    setState(next);
    syncOut(next);
  };

  const handleBito = () => {
    if (state.turn !== 'me' || state.table.length === 0 || state.table.some((p) => !p.def)) return;
    const next = { ...state, myHand: [...state.myHand], oppHand: [...state.oppHand], deck: [...state.deck], table: [] };
    while (next.myHand.length < 6 && next.deck.length) next.myHand.push(next.deck.shift());
    while (next.oppHand.length < 6 && next.deck.length) next.oppHand.push(next.deck.shift());
    next.turn = 'opp';
    setState(next);
    syncOut(next);
  };

  const handleTake = () => {
    if (state.turn !== 'opp' || state.table.length === 0) return;
    const next = { ...state, myHand: [...state.myHand], oppHand: [...state.oppHand], deck: [...state.deck], table: [] };
    state.table.forEach((p) => {
      next.myHand.push(p.atk);
      if (p.def) next.myHand.push(p.def);
    });
    while (next.oppHand.length < 6 && next.deck.length) next.oppHand.push(next.deck.shift());
    next.turn = 'opp';
    setState(next);
    syncOut(next);
  };

  const isRed = (s) => s === '♥' || s === '♦';

  return (
    <div style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <div className="pill-row">
        <button className={`pill-btn ${variant === 'podkidnoy' ? 'active' : ''}`} onClick={() => setVariant('podkidnoy')}>
          Подкидной
        </button>
        <button className={`pill-btn ${variant === 'perevodnoy' ? 'active' : ''}`} onClick={() => setVariant('perevodnoy')}>
          Переводной
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 12 }}>
        <span>Козырь: <strong style={{ color: isRed(state.trump) ? '#f43f5e' : '#fff', fontSize: 15 }}>{state.trump}</strong></span>
        <span>Колода: {state.deck.length}</span>
        <span>У соперника: {state.oppHand.length}</span>
      </div>

      {/* Table */}
      <div style={{ minHeight: 90, width: '100%', background: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 10, display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', alignItems: 'center' }}>
        {state.table.length === 0 && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{state.turn === 'me' ? 'Ваш ход — выберите карту' : 'Ожидание атаки соперника...'}</span>}
        {state.table.map((pair, i) => (
          <div key={i} style={{ display: 'flex', gap: 2 }}>
            <div style={{ padding: '8px 10px', borderRadius: 8, background: '#f8fafc', color: isRed(pair.atk.s) ? '#e11d48' : '#0f172a', fontWeight: 700, fontSize: 14 }}>
              {rankLabel(pair.atk.r)}{pair.atk.s}
            </div>
            {pair.def && (
              <div style={{ padding: '8px 10px', borderRadius: 8, background: '#cbd5e1', color: isRed(pair.def.s) ? '#e11d48' : '#0f172a', fontWeight: 700, fontSize: 14 }}>
                {rankLabel(pair.def.r)}{pair.def.s}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* My Hand */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {state.myHand.map((c) => (
          <button
            key={c.id}
            onClick={() => playCard(c)}
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.2)',
              background: '#f8fafc',
              color: isRed(c.s) ? '#e11d48' : '#0f172a',
              fontWeight: 800,
              fontSize: 15,
              cursor: 'pointer'
            }}
          >
            {rankLabel(c.r)}{c.s}
          </button>
        ))}
      </div>

      {state.winner && <div style={{ color: '#34d399', fontWeight: 700 }}>{state.winner}</div>}

      <div style={{ display: 'flex', gap: 8 }}>
        {state.turn === 'me' && state.table.length > 0 && !state.table.some((p) => !p.def) && (
          <button className="primary-btn" onClick={handleBito}>Бито</button>
        )}
        {state.turn === 'opp' && state.table.some((p) => !p.def) && (
          <button className="secondary-btn" onClick={handleTake}>Беру</button>
        )}
        <button className="secondary-btn" onClick={() => initDeal(true)}>Новая раздача</button>
      </div>
    </div>
  );
}
