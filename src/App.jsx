import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Share2, RotateCcw, Users, Sparkles } from 'lucide-react';
import VoidCanvas from './components/VoidCanvas.jsx';
import { LAYERS } from './data/philosophy.js';
import { BOT_USERNAME, APP_SHORT_NAME } from './config.js';
import {
  initTelegram,
  hapticImpact,
  hapticNotification,
  saveProgress,
  shareResult
} from './utils/telegram.js';
import { soundEngine } from './utils/soundEngine.js';
import { quantumSync } from './utils/quantumSync.js';

export default function App() {
  const [layerIdx, setLayerIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [thoughtIndex, setThoughtIndex] = useState(0);
  const [silenceScore, setSilenceScore] = useState(100);

  // Состояния 6-го уровня (Квантовая синхронизация двоих)
  const [partnerConnected, setPartnerConnected] = useState(false);
  const [partnerPos, setPartnerPos] = useState({ x: 0.6, y: 0, active: false });
  const [syncCompleted, setSyncCompleted] = useState(false);

  const holdTimerRef = useRef(null);
  const silenceScoreRef = useRef(100);
  const myPosRef = useRef({ x: -0.6, y: 0, active: false });
  const partnerPosRef = useRef({ x: 0.6, y: 0, active: false });

  const currentLayer = LAYERS[layerIdx];

  useEffect(() => {
    silenceScoreRef.current = silenceScore;
  }, [silenceScore]);

  // Инициализация Telegram и проверка входящей ссылки startapp=sync_...
  useEffect(() => {
    initTelegram();

    const incomingRoom = quantumSync.getIncomingRoom();
    if (incomingRoom) {
      setLayerIdx(5);
      quantumSync.connect(incomingRoom, {
        onPartnerJoin: () => {
          setPartnerConnected(true);
          hapticNotification('success');
        },
        onPartnerMove: (pos) => {
          partnerPosRef.current = pos;
          setPartnerPos(pos);
        }
      });
    }

    return () => quantumSync.disconnect();
  }, []);

  // Логика СЛОЯ 2: Наблюдение без прикосновений (8 секунд тишины)
  useEffect(() => {
    if (layerIdx !== 1) return;

    const target = LAYERS[1].target;
    const thoughtsLen = LAYERS[1].thoughts.length;

    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev + 0.25 >= target) {
          clearInterval(timer);
          advanceLayer();
          return target;
        }
        return prev + 0.25;
      });
    }, 250);

    const thoughtTimer = setInterval(() => {
      setThoughtIndex((prev) => (prev + 1) % thoughtsLen);
    }, 3500);

    return () => {
      clearInterval(timer);
      clearInterval(thoughtTimer);
    };
  }, [layerIdx]);

  // Логика СЛОЯ 4: Удержание импульса в центре
  useEffect(() => {
    if (layerIdx !== 3 || !isHolding) return;

    const target = LAYERS[3].target;
    holdTimerRef.current = setInterval(() => {
      hapticImpact('light');
      setProgress((prev) => {
        if (prev + 8 >= target) {
          clearInterval(holdTimerRef.current);
          setIsHolding(false);
          advanceLayer();
          return target;
        }
        return prev + 8;
      });
    }, 200);

    return () => clearInterval(holdTimerRef.current);
  }, [layerIdx, isHolding]);

  // Логика СЛОЯ 6: Проверка сближения двух сознаний в реальном времени (без сброса таймера при движении)
  useEffect(() => {
    if (layerIdx !== 5 || syncCompleted) return;

    const interval = setInterval(() => {
      const me = myPosRef.current;
      const partner = partnerPosRef.current;
      if (!me.active || !partner.active) return;

      const dist = Math.hypot(me.x - partner.x, me.y - partner.y);
      if (dist < 0.48) {
        hapticImpact('medium');
        setProgress((prev) => {
          if (prev + 6 >= 100) {
            clearInterval(interval);
            setSyncCompleted(true);
            hapticNotification('success');
            soundEngine.pulse();
            return 100;
          }
          return prev + 6;
        });
      }
    }, 150);

    return () => clearInterval(interval);
  }, [layerIdx, syncCompleted]);

  const advanceLayer = () => {
    hapticNotification('success');
    soundEngine.pulse();
    setLayerIdx((prev) => {
      const next = Math.min(prev + 1, 4);
      soundEngine.setLayerFrequency(next);
      saveProgress(next, silenceScoreRef.current);
      return next;
    });
    setProgress(0);
  };

  const handleTap = () => {
    if (!soundOn) {
      const started = soundEngine.toggle();
      setSoundOn(started);
    }

    if (layerIdx === 0) {
      hapticImpact('medium');
      soundEngine.pulse();
      setProgress((prev) => {
        if (prev + 1 >= LAYERS[0].target) {
          advanceLayer();
          return 0;
        }
        return prev + 1;
      });
    }

    if (layerIdx === 1) {
      hapticImpact('rigid');
      setProgress(0);
      setSilenceScore((s) => Math.max(42, s - 7));
    }

    if (layerIdx === 3) {
      setIsHolding(true);
    }
  };

  const handlePointerUp = () => {
    if (isHolding) setIsHolding(false);
  };

  const handleSwipeDelta = (delta) => {
    if (layerIdx === 2) {
      const target = LAYERS[2].target;
      setProgress((prev) => {
        const next = prev + delta;
        if (Math.floor(next / 25) > Math.floor(prev / 25)) {
          hapticImpact('soft');
        }
        if (next >= target) {
          advanceLayer();
          return 0;
        }
        return next;
      });
    }
  };

  const handleSyncPointerMove = (pos) => {
    if (layerIdx !== 5) return;
    myPosRef.current = pos;
    quantumSync.sendState({ type: 'move', ...pos });
  };

  const handleInvitePartner = () => {
    hapticImpact('medium');
    const room = quantumSync.createRoom();
    const inviteUrl = quantumSync.getInviteLink(BOT_USERNAME, APP_SHORT_NAME);

    setLayerIdx(5);
    setProgress(0);
    setSyncCompleted(false);
    soundEngine.setLayerFrequency(5);

    quantumSync.connect(room, {
      onPartnerJoin: () => {
        setPartnerConnected(true);
        hapticNotification('success');
      },
      onPartnerMove: (pos) => {
        partnerPosRef.current = pos;
        setPartnerPos(pos);
      }
    });

    const shareLink = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(
      'Войди в резонанс со мной. Удерживай экран, чтобы объединить наши пространства в AETHER.'
    )}`;

    if (window.Telegram?.WebApp?.openTelegramLink) {
      window.Telegram.WebApp.openTelegramLink(shareLink);
    } else {
      window.open(shareLink, '_blank');
    }
  };

  const handleShareSilence = () => {
    hapticImpact('light');
    const botUrl =
      BOT_USERNAME && BOT_USERNAME !== 'YOUR_BOT_USERNAME'
        ? `https://t.me/${BOT_USERNAME}/${APP_SHORT_NAME}`
        : window.location.href;
    shareResult(silenceScore, botUrl);
  };

  const handleToggleSound = (e) => {
    e.stopPropagation();
    const state = soundEngine.toggle();
    setSoundOn(state);
    hapticImpact('light');
  };

  const handleRestart = () => {
    hapticImpact('medium');
    quantumSync.disconnect();
    setLayerIdx(0);
    setProgress(0);
    setSilenceScore(100);
    setPartnerConnected(false);
    setSyncCompleted(false);
    myPosRef.current = { x: -0.6, y: 0, active: false };
    partnerPosRef.current = { x: 0.6, y: 0, active: false };
    soundEngine.setLayerFrequency(0);
  };

  const progressPercent = Math.min(100, Math.round((progress / currentLayer.target) * 100));

  return (
    <div className="app-container" onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}>
      <VoidCanvas
        layer={layerIdx}
        progress={progress}
        isHolding={isHolding}
        partnerPos={partnerPos}
        onTap={handleTap}
        onSwipeDelta={handleSwipeDelta}
        onSyncPointerMove={handleSyncPointerMove}
      />

      <div className="ui-layer">
        <div className="top-bar">
          <div className="layer-badge">{currentLayer.code}</div>
          <button className="sound-btn" onClick={handleToggleSound} aria-label="Звук">
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>

        {layerIdx === 1 && (
          <div className="thought-bubble">
            {currentLayer.thoughts[thoughtIndex]}
          </div>
        )}

        <div className="bottom-card">
          <h1 className="philosophy-title">{currentLayer.title}</h1>
          <p className="philosophy-text">
            {layerIdx === 5 && syncCompleted
              ? 'Граница между «Я» и «Другим» растворилась. Два сознания звучат как единый аккорд.'
              : currentLayer.text}
          </p>

          {layerIdx < 4 && (
            <>
              <div className="action-hint">
                <span>{currentLayer.instruction}</span>
                <span>{progressPercent}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
            </>
          )}

          {layerIdx === 4 && (
            <div>
              <div className="action-hint">
                <span>Твой Индекс Тишины</span>
                <span>{silenceScore}%</span>
              </div>

              <button className="primary-btn sync-btn" onClick={handleInvitePartner}>
                <span className="btn-inner">
                  <Users size={15} /> Открыть Слой VI: Синхронизация двоих
                </span>
              </button>

              <button className="primary-btn" onClick={handleShareSilence}>
                <span className="btn-inner">
                  <Share2 size={15} /> Поделиться Индексом Тишины
                </span>
              </button>

              <button className="primary-btn ghost-btn" onClick={handleRestart}>
                <span className="btn-inner">
                  <RotateCcw size={13} /> Пройти заново
                </span>
              </button>
            </div>
          )}

          {layerIdx === 5 && (
            <div>
              <div className="action-hint">
                <span>
                  {syncCompleted
                    ? 'Единство достигнуто'
                    : partnerConnected
                    ? 'Второе сознание в поле! Соедините сферы'
                    : 'Ожидание подключения второго человека...'}
                </span>
                <span>{progressPercent}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>

              {!partnerConnected && (
                <button className="primary-btn" onClick={handleInvitePartner}>
                  <span className="btn-inner">
                    <Share2 size={15} /> Отправить ссылку еще раз
                  </span>
                </button>
              )}

              {syncCompleted && (
                <button className="primary-btn" onClick={handleRestart}>
                  <span className="btn-inner">
                    <Sparkles size={15} /> Вернуться к истоку
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
