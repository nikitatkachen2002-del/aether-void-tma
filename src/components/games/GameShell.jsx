import React, { useEffect, useState } from 'react';
import { ArrowLeft, Share2, Users, Bot, Globe, MessageSquare, Send } from 'lucide-react';
import { quantumSync } from '../../utils/quantumSync';
import { openTelegramShare, hapticImpact } from '../../utils/telegram';

export default function GameShell({
  game,
  identity,
  initialRoomId = null,
  onExit,
  children
}) {
  const [mode, setMode] = useState(initialRoomId ? 'online' : 'ai'); // 'ai' | 'online'
  const [roomId, setRoomId] = useState(initialRoomId || `g_${game.id}_global1`);
  const [peers, setPeers] = useState([]); // [{ id, callsign }]
  const [isHost, setIsHost] = useState(true);
  const [chatOpen, setChatOpen] = useState(game.id === 'lotto');
  const [messages, setMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [roomEvents, setRoomEvents] = useState(null);

  useEffect(() => {
    quantumSync.setActivity(`game_${game.id}`);
    return () => {
      quantumSync.setActivity('menu');
    };
  }, [game.id]);

  useEffect(() => {
    if (mode !== 'online') {
      quantumSync.leaveRoom();
      setPeers([]);
      setIsHost(true);
      return;
    }

    const peerMap = new Map();
    peerMap.set(quantumSync.peerId, { id: quantumSync.peerId, callsign: identity.callsign });

    const recalcHost = () => {
      const sorted = Array.from(peerMap.keys()).sort();
      setIsHost(sorted[0] === quantumSync.peerId);
      setPeers(Array.from(peerMap.values()));
    };

    const unsub = quantumSync.joinRoom(roomId, (data) => {
      if (data.type === 'room_hello' || data.type === 'room_ack') {
        peerMap.set(data.sender, { id: data.sender, callsign: data.callsign || 'ASTRAL' });
        recalcHost();
        if (data.type === 'room_hello') {
          quantumSync.sendRoom({ type: 'room_ack', callsign: identity.callsign });
        }
      } else if (data.type === 'room_bye') {
        peerMap.delete(data.sender);
        recalcHost();
      } else if (data.type === 'chat') {
        setMessages((prev) => [...prev.slice(-24), { sender: data.callsign || 'Аноним', text: data.text }]);
      } else {
        setRoomEvents({ ...data, _ts: performance.now() });
      }
    });

    recalcHost();
    const helloTimer = setTimeout(() => {
      quantumSync.sendRoom({ type: 'room_hello', callsign: identity.callsign });
    }, 250);

    const pingInterval = setInterval(() => {
      quantumSync.sendRoom({ type: 'room_ack', callsign: identity.callsign });
    }, 6000);

    return () => {
      clearTimeout(helloTimer);
      clearInterval(pingInterval);
      quantumSync.sendRoom({ type: 'room_bye' });
      unsub();
      quantumSync.leaveRoom();
    };
  }, [mode, roomId, identity.callsign]);

  const handleGlobalOnline = () => {
    hapticImpact('light');
    setRoomId(`g_${game.id}_global1`);
    setMode('online');
  };

  const handlePrivateInvite = () => {
    hapticImpact('medium');
    const priv = `g_${game.id}_${Math.random().toString(36).substring(2, 7)}`;
    setRoomId(priv);
    setMode('online');
    const link = quantumSync.getInviteLink(priv);
    openTelegramShare(link, `Присоединяйся в «${game.name}» в AETHER! Анонимная дуэль без лагов.`);
  };

  const sendChat = (e) => {
    e.preventDefault();
    const txt = chatText.trim();
    if (!txt) return;
    setMessages((prev) => [...prev.slice(-24), { sender: identity.callsign, text: txt }]);
    if (mode === 'online') {
      quantumSync.sendRoom({ type: 'chat', callsign: identity.callsign, text: txt });
    }
    setChatText('');
  };

  return (
    <div className="game-screen">
      <div className="game-header">
        <button className="secondary-btn" onClick={onExit}>
          <ArrowLeft size={14} /> Меню
        </button>

        <div style={{ textAlign: 'center', flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>{game.icon} {game.shortName}</div>
          <div style={{ fontSize: 10, color: 'var(--muted)' }}>
            {mode === 'ai' ? 'Режим: против Бота' : `Онлайн • Игроков: ${peers.length}`}
          </div>
        </div>

        <div className="top-actions">
          <button
            className={`icon-btn ${chatOpen ? 'active' : ''}`}
            onClick={() => setChatOpen((v) => !v)}
            title="Чат комнаты"
          >
            <MessageSquare size={14} />
          </button>
        </div>
      </div>

      {/* Mode & Invite Bar */}
      <div className="pill-row" style={{ padding: '6px 0', justifyContent: 'center' }}>
        <button
          className={`pill-btn ${mode === 'ai' ? 'active' : ''}`}
          onClick={() => setMode('ai')}
        >
          <Bot size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          С ботом
        </button>
        <button
          className={`pill-btn ${mode === 'online' && roomId.endsWith('global1') ? 'active' : ''}`}
          onClick={handleGlobalOnline}
        >
          <Globe size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Мир 1v1/Все
        </button>
        <button className="pill-btn" onClick={handlePrivateInvite}>
          <Share2 size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Пригласить друга
        </button>
        {mode === 'online' && (
          <span className="pill-btn" style={{ borderColor: '#34d399', color: '#34d399' }}>
            <Users size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {peers.length}
          </span>
        )}
      </div>

      <div className="game-body">
        {children({
          mode,
          isHost,
          peers,
          myPeerId: quantumSync.peerId,
          identity,
          lastEvent: roomEvents,
          sendEvent: (payload, throttleMs = 0) => {
            if (mode === 'online') quantumSync.sendRoom(payload, throttleMs);
          }
        })}
      </div>

      {chatOpen && (
        <div className="chat-box">
          <div className="chat-messages">
            {messages.length === 0 && (
              <span style={{ color: 'var(--muted)' }}>Анонимный чат комнаты пуст...</span>
            )}
            {messages.map((m, i) => (
              <div key={i}>
                <strong style={{ color: '#38bdf8' }}>{m.sender}:</strong> {m.text}
              </div>
            ))}
          </div>
          <form className="chat-input-row" onSubmit={sendChat}>
            <input
              className="chat-input"
              placeholder="Написать в комнату..."
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              maxLength={120}
            />
            <button type="submit" className="secondary-btn">
              <Send size={13} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
