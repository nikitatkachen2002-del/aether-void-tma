import React, { useEffect, useState } from 'react';
import { hapticImpact, hapticNotification } from '../../utils/telegram';
import { soundEngine } from '../../utils/soundEngine';

function createDominoSet() {
  const tiles = [];
  for (let a = 0; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      tiles.push({ a, b, id: `${a}-${b}` });
    }
  }
  return tiles.sort(() => Math.random() - 0.5);
}

export default function DominoGame({ mode, isHost, lastEvent, sendEvent }) {
  const [variant, setVariant] = useState('kozel'); // kozel | block
  const [state, setState] = useState(null);

  const initMatch = (broadcast = true) => {
    const deck = createDominoSet();
    const myHand = deck.splice(0, 7);
    const oppHand = deck.splice(0, 7);
    const next = {
      bazar: deck,
      myHand,
      oppHand,
      chain: [],
      turn: 'me',
      winner: null
    };
    setState(next);
    if (broadcast && mode === 'online') {
      sendEvent({
        type: 'domino_init',
        bazar: next.bazar,
        myHand: next.oppHand,
        oppHand: next.myHand,
        turn: 'opp'
      });
    }
  };

  useEffect(() => {
    if (mode === 'ai' || isHost) initMatch(true);
  }, [mode, isHost]);

  useEffect(() => {
    if (!lastEvent || mode !== 'online') return;
    if (lastEvent.type === 'domino_init') {
      setState({
        bazar: lastEvent.bazar,
        myHand: lastEvent.myHand,
        oppHand: lastEvent.oppHand,
        chain: [],
        turn: lastEvent.turn,
        winner: null
      });
    } else if (lastEvent.type === 'domino_sync') {
      setState((prev) => ({
        ...prev,
        bazar: lastEvent.bazar,
        myHand: lastEvent.oppHand,
        oppHand: lastEvent.myHand,
        chain: lastEvent.chain,
        turn: lastEvent.turn === 'me' ? 'opp' : 'me',
        winner: lastEvent.winner === 'me' ? 'Соперник победил' : lastEvent.winner === 'opp' ? 'Вы победили!' : null
      }));
    }
  }, [lastEvent, mode]);

  const syncOut = (next) => {
    if (mode === 'online') {
      sendEvent({
        type: 'domino_sync',
        bazar: next.bazar,
        myHand: next.myHand,
        oppHand: next.oppHand,
        chain: next.chain,
        turn: next.turn,
        winner: next.winner ? (next.winner.includes('Вы') ? 'me' : 'opp') : null
      });
    }
  };

  const canPlace = (tile, chain) => {
    if (chain.length === 0) return 'right';
    const leftEnd = chain[0].a;
    const rightEnd = chain[chain.length - 1].b;
    if (tile.b === leftEnd || tile.a === leftEnd) return 'left';
    if (tile.a === rightEnd || tile.b === rightEnd) return 'right';
    return null;
  };

  const placeTile = (tile, hand, chain) => {
    const newChain = [...chain];
    if (newChain.length === 0) {
      newChain.push(tile);
    } else {
      const leftEnd = newChain[0].a;
      const rightEnd = newChain[newChain.length - 1].b;
      if (tile.b === leftEnd) newChain.unshift(tile);
      else if (tile.a === leftEnd) newChain.unshift({ a: tile.b, b: tile.a, id: tile.id });
      else if (tile.a === rightEnd) newChain.push(tile);
      else if (tile.b === rightEnd) newChain.push({ a: tile.b, b: tile.a, id: tile.id });
    }
    return {
      newChain,
      newHand: hand.filter((t) => t.id !== tile.id)
    };
  };

  // AI Turn
  useEffect(() => {
    if (mode !== 'ai' || !state || state.turn !== 'opp' || state.winner) return;
    const t = setTimeout(() => {
      const next = { ...state, bazar: [...state.bazar], oppHand: [...state.oppHand], chain: [...state.chain] };
      let move = next.oppHand.find((tile) => canPlace(tile, next.chain));
      while (!move && variant === 'kozel' && next.bazar.length > 0) {
        const drawn = next.bazar.shift();
        next.oppHand.push(drawn);
        if (canPlace(drawn, next.chain)) move = drawn;
      }
      if (move) {
        const res = placeTile(move, next.oppHand, next.chain);
        next.chain = res.newChain;
        next.oppHand = res.newHand;
        soundEngine.sfx('hit');
      }
      if (next.oppHand.length === 0) next.winner = 'Бот победил!';
      next.turn = 'me';
      setState(next);
    }, 650);
    return () => clearTimeout(t);
  }, [mode, state, variant]);

  if (!state) return null;

  const handleMyTile = (tile) => {
    if (state.turn !== 'me' || state.winner) return;
    if (!canPlace(tile, state.chain)) {
      hapticImpact('rigid');
      return;
    }
    const res = placeTile(tile, state.myHand, state.chain);
    const next = {
      ...state,
      chain: res.newChain,
      myHand: res.newHand,
      turn: 'opp',
      winner: res.newHand.length === 0 ? 'Вы победили!' : null
    };
    hapticImpact('light');
    soundEngine.sfx(next.winner ? 'win' : 'hit');
    setState(next);
    syncOut(next);
  };

  const handleDrawOrPass = () => {
    if (state.turn !== 'me' || state.winner) return;
    const next = { ...state, bazar: [...state.bazar], myHand: [...state.myHand] };
    if (variant === 'kozel' && next.bazar.length > 0) {
      next.myHand.push(next.bazar.shift());
      setState(next);
      syncOut(next);
    } else {
      next.turn = 'opp';
      setState(next);
      syncOut(next);
    }
  };

  return (
    <div style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <div className="pill-row">
        <button className={`pill-btn ${variant === 'kozel' ? 'active' : ''}`} onClick={() => setVariant('kozel')}>
          Козёл (с базаром)
        </button>
        <button className={`pill-btn ${variant === 'block' ? 'active' : ''}`} onClick={() => setVariant('block')}>
          Блок
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 12 }}>
        <span>Базар: {state.bazar.length}</span>
        <span style={{ color: state.turn === 'me' ? '#34d399' : '#fbbf24' }}>
          {state.winner || (state.turn === 'me' ? 'Ваш ход' : 'Ход соперника...')}
        </span>
        <span>У соперника: {state.oppHand.length}</span>
      </div>

      {/* Board Chain */}
      <div style={{ width: '100%', minHeight: 84, background: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 10, display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center', alignItems: 'center' }}>
        {state.chain.length === 0 && <span style={{ fontSize: 12, color: 'var(--muted)' }}>Выложите первую костяшку</span>}
        {state.chain.map((t, i) => (
          <div key={i} style={{ padding: '6px 8px', borderRadius: 6, background: '#e2e8f0', color: '#0f172a', fontWeight: 800, fontSize: 13 }}>
            {t.a}|{t.b}
          </div>
        ))}
      </div>

      {/* My Tiles */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {state.myHand.map((t) => {
          const playable = state.turn === 'me' && canPlace(t, state.chain);
          return (
            <button
              key={t.id}
              onClick={() => handleMyTile(t)}
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                border: playable ? '2px solid #34d399' : '1px solid rgba(255,255,255,0.2)',
                background: '#f8fafc',
                color: '#0f172a',
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer'
              }}
            >
              {t.a}|{t.b}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {state.turn === 'me' && !state.winner && (
          <button className="primary-btn" onClick={handleDrawOrPass}>
            {variant === 'kozel' && state.bazar.length > 0 ? 'Взять с базара' : 'Пас'}
          </button>
        )}
        <button className="secondary-btn" onClick={() => initMatch(true)}>Заново</button>
      </div>
    </div>
  );
}
