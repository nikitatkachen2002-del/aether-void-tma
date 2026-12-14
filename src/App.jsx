import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Volume2,
  VolumeX,
  Share2,
  RotateCcw,
  Users,
  Sparkles,
  Mic,
  MicOff,
  Compass,
  Sliders,
  Radio,
  Image as ImageIcon,
  Smartphone
} from 'lucide-react';
import VoidCanvas from './components/VoidCanvas.jsx';
import ZenDock from './components/ZenDock.jsx';
import ArtifactModal from './components/ArtifactModal.jsx';
import { LAYERS, FRACTAL_PALETTES } from './data/philosophy.js';
import { calculateArchetype } from './data/archetypes.js';
import { BOT_USERNAME, APP_SHORT_NAME } from './config.js';
import {
  initTelegram,
  hapticImpact,
  hapticNotification,
  saveProgress,
  loadProgress,
  addToHomeScreen,
  shareLinkToTelegram
} from './utils/telegram.js';
import { soundEngine } from './utils/soundEngine.js';
import { micAnalyzer } from './utils/micAnalyzer.js';
import { quantumNetwork } from './utils/quantumSync.js';

export default function App() {
  const [layerIdx, setLayerIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [thoughtIndex, setThoughtIndex] = useState(0);
  const [silenceScore, setSilenceScore] = useState(100);

  // Режим песочницы (Zen Mode), частота, цвет фрактала, датчики и микрофон
  const [zenMode, setZenMode] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [geometryIdx, setGeometryIdx] = useState(0);
  const [palette, setPalette] = useState(FRACTAL_PALETTES[0]);
  const [frequencyHz, setFrequencyHz] = useState(432);
  const [entropy, setEntropy] = useState(0.22);
  const [micActive, setMicActive] = useState(false);
  const [gyroEnabled, setGyroEnabled] = useState(false);

  // Живой эфир (счетчик людей онлайн и световые волны)
  const [onlineCount, setOnlineCount] = useState(1);
  const [globalWaveTrigger, setGlobalWaveTrigger] = useState(0);

  // Комната 1-на-1 или до 5 человек (с голосом WebRTC + фракталы)
  const [roomMode, setRoomMode] = useState('1v1');
  const [roomPeers, setRoomPeers] = useState([]);
  const [roomMicMuted, setRoomMicMuted] = useState(false);
  const [syncCompleted, setSyncCompleted] = useState(false);

  // Генератор PNG-карточки для соцсетей
  const [artifactOpen, setArtifactOpen] = useState(false);

  // Телеметрия для расчёта Архетипа
  const tapIntervalsRef = useRef([]);
  const lastTapTimeRef = useRef(0);
  const swipeSmoothnessRef = useRef(50);
  const holdTimerRef = useRef(null);
  const silenceScoreRef = useRef(100);
  const myPosRef = useRef({ x: 0, y: 0, active: false });
  const roomPeersRef = useRef([]);
  const canvasRef = useRef(null);

  const currentLayer = LAYERS[layerIdx];

  useEffect(() => {
    silenceScoreRef.current = silenceScore;
  }, [silenceScore]);

  useEffect(() => {
    roomPeersRef.current = roomPeers;
  }, [roomPeers]);

  // Инициализация Telegram, загрузка сохранения, запуск Живого Эфира и проверка ссылки комнаты
  useEffect(() => {
    initTelegram();

    loadProgress((saved) => {
      if (saved?.paletteId) {
        const found = FRACTAL_PALETTES.find((p) => p.id === saved.paletteId);
        if (found) setPalette(found);
      }
      if (saved?.frequencyHz) setFrequencyHz(saved.frequencyHz);
    });

    quantumNetwork.initGlobalPulse({
      onOnlineCountChange: (count) => setOnlineCount(count),
      onGlobalWave: () => {
        setGlobalWaveTrigger((n) => n + 1);
        hapticImpact('soft');
        soundEngine.pulse(528);
      }
    });

    const incoming = quantumNetwork.getIncomingRoom();
    if (incoming) {
      // В комнате включаем живой голосовой эфир; отключаем соло-анализатор, чтобы не было конфликта
      micAnalyzer.stop();
      setMicActive(false);

      setRoomMode(incoming.mode);
      setLayerIdx(5);
      quantumNetwork.joinRoom(incoming.roomId, incoming.mode, {
        enableVoice: true,
        onPeersUpdate: (peers) => setRoomPeers(peers)
      });
    }

    return () => {
      micAnalyzer.stop();
      soundEngine.stop();
      quantumNetwork.disconnectAll();
    };
  }, []);

  // Логика СЛОЯ 2: Наблюдение без прикосновений (8 секунд тишины)
  useEffect(() => {
    if (zenMode || layerIdx !== 1) return;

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
  }, [layerIdx, zenMode]);

  // Логика СЛОЯ 4: Удержание импульса и отправка волны в Живой Эфир
  useEffect(() => {
    if (zenMode || layerIdx !== 3 || !isHolding) return;

    const target = LAYERS[3].target;
    holdTimerRef.current = setInterval(() => {
      hapticImpact('light');
      setProgress((prev) => {
        if (prev + 8 >= target) {
          clearInterval(holdTimerRef.current);
          setIsHolding(false);
          quantumNetwork.sendGlobalWave(palette.primary);
          setGlobalWaveTrigger((n) => n + 1);
          advanceLayer();
          return target;
        }
        return prev + 8;
      });
    }, 200);

    return () => clearInterval(holdTimerRef.current);
  }, [layerIdx, isHolding, zenMode, palette]);

  // Логика СЛОЯ 6: Проверка сближения фракталов в комнате (1-на-1 или до 5 человек)
  useEffect(() => {
    if (zenMode || layerIdx !== 5 || syncCompleted) return;

    const interval = setInterval(() => {
      const me = myPosRef.current;
      const peers = roomPeersRef.current;
      if (!me.active || peers.length === 0) return;

      const anyClose = peers.some(
        (p) => p.active && Math.hypot(me.x - p.x, me.y - p.y) < 0.55
      );

      if (anyClose) {
        hapticImpact('medium');
        setProgress((prev) => {
          if (prev + 6 >= 100) {
            clearInterval(interval);
            setSyncCompleted(true);
            hapticNotification('success');
            soundEngine.pulse(528);
            return 100;
          }
          return prev + 6;
        });
      }
    }, 150);

    return () => clearInterval(interval);
  }, [layerIdx, syncCompleted, zenMode]);

  const archetype = useMemo(
    () =>
      calculateArchetype({
        silenceScore,
        tapIntervals: tapIntervalsRef.current,
        swipeSmoothness: swipeSmoothnessRef.current
      }),
    [silenceScore, layerIdx]
  );

  const advanceLayer = () => {
    hapticNotification('success');
    soundEngine.pulse();
    setLayerIdx((prev) => {
      const next = Math.min(prev + 1, 4);
      soundEngine.setLayerFrequency(next);
      saveProgress({
        layerId: next,
        silenceScore: silenceScoreRef.current,
        paletteId: palette.id,
        frequencyHz
      });
      return next;
    });
    setProgress(0);
  };

  const handleTap = () => {
    if (!soundOn && layerIdx !== 5) {
      const started = soundEngine.toggle();
      setSoundOn(started);
    }

    if (zenMode) return;

    if (layerIdx === 0) {
      const now = performance.now();
      if (lastTapTimeRef.current > 0) {
        tapIntervalsRef.current.push(now - lastTapTimeRef.current);
      }
      lastTapTimeRef.current = now;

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
    if (zenMode) return;
    if (layerIdx === 2) {
      swipeSmoothnessRef.current = Math.min(100, swipeSmoothnessRef.current + 1.5);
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
    quantumNetwork.sendRoomState({
      ...pos,
      color: palette.primary
    });
  };

  // Переключение соло-микрофона (реакция фрактала БЕЗ вывода звука)
  const handleToggleSoloMic = async () => {
    hapticImpact('light');
    if (micActive) {
      micAnalyzer.stop();
      setMicActive(false);
    } else {
      const ok = await micAnalyzer.start();
      setMicActive(ok);
      if (ok) hapticNotification('success');
    }
  };

  // Включение/выключение гироскопа с запросом прав на iOS
  const handleToggleGyro = async () => {
    hapticImpact('light');
    if (gyroEnabled) {
      setGyroEnabled(false);
      return;
    }
    try {
      if (typeof DeviceOrientationEvent?.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return;
      }
      setGyroEnabled(true);
      hapticNotification('success');
    } catch (_) {
      setGyroEnabled(true);
    }
  };

  // Создание комнаты 1-на-1 или до 5 человек со звуком (голосом)
  const handleCreateVoiceRoom = async (mode = '1v1') => {
    hapticImpact('medium');
    // Выключаем соло-микрофон, так как в комнате микрофон работает для голосового эфира
    micAnalyzer.stop();
    setMicActive(false);

    const room = quantumNetwork.createRoom(mode);
    const inviteUrl = quantumNetwork.getInviteLink(BOT_USERNAME, APP_SHORT_NAME);

    setRoomMode(mode);
    setZenMode(false);
    setLayerIdx(5);
    setProgress(0);
    setSyncCompleted(false);
    setRoomMicMuted(false);

    await quantumNetwork.joinRoom(room, mode, {
      enableVoice: true,
      onPeersUpdate: (peers) => setRoomPeers(peers)
    });

    const label = mode === 'group5' ? 'групповое поле (до 5 человек)' : 'квантовый резонанс 1-на-1';
    shareLinkToTelegram(
      inviteUrl,
      `Войди в ${label} со мной в AETHER. Включи звук и соедини наши фракталы!`
    );
  };

  const handleToggleRoomMic = () => {
    hapticImpact('light');
    const muted = quantumNetwork.toggleRoomMicMute();
    setRoomMicMuted(muted);
  };

  const handleSelectPalette = (newPal) => {
    hapticImpact('light');
    setPalette(newPal);
    saveProgress({ layerId: layerIdx, silenceScore, paletteId: newPal.id, frequencyHz });
    if (layerIdx === 5) {
      quantumNetwork.sendRoomState({ ...myPosRef.current, color: newPal.primary }, true);
    }
  };

  const handleSelectFrequency = (hz) => {
    hapticImpact('light');
    setFrequencyHz(hz);
    soundEngine.setSolfeggioFrequency(hz);
    if (!soundOn) {
      const started = soundEngine.toggle();
      setSoundOn(started);
    }
    saveProgress({ layerId: layerIdx, silenceScore, paletteId: palette.id, frequencyHz: hz });
  };

  const handleToggleSound = (e) => {
    e.stopPropagation();
    const state = soundEngine.toggle();
    setSoundOn(state);
    hapticImpact('light');
  };

  const handleSendWaveNow = () => {
    hapticImpact('medium');
    soundEngine.pulse(528);
    quantumNetwork.sendGlobalWave(palette.primary);
    setGlobalWaveTrigger((n) => n + 1);
  };

  const handleRestart = () => {
    hapticImpact('medium');
    quantumNetwork.leaveRoom();
    setZenMode(false);
    setLayerIdx(0);
    setProgress(0);
    setSilenceScore(100);
    setSyncCompleted(false);
    tapIntervalsRef.current = [];
    lastTapTimeRef.current = 0;
    soundEngine.setLayerFrequency(0);
  };

  const progressPercent = Math.min(100, Math.round((progress / currentLayer.target) * 100));

  return (
    <div className="app-container" onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}>
      <VoidCanvas
        layer={layerIdx}
        progress={progress}
        isHolding={isHolding}
        zenMode={zenMode}
        geometryIdx={geometryIdx}
        palette={palette}
        entropy={entropy}
        gyroEnabled={gyroEnabled}
        globalWaveTrigger={globalWaveTrigger}
        roomPeers={roomPeers}
        onTap={handleTap}
        onSwipeDelta={handleSwipeDelta}
        onSyncPointerMove={handleSyncPointerMove}
        canvasRefOut={canvasRef}
      />

      <div className="ui-layer">
        {!hudHidden && (
          <div className="top-bar">
            <div className="top-left-group">
              <div className="layer-badge">{zenMode ? 'ZEN // ПЕСОЧНИЦА' : currentLayer.code}</div>
              <div className="live-pill" onClick={handleSendWaveNow} style={{ pointerEvents: 'auto', cursor: 'pointer' }}>
                <span className="live-dot" />
                <span>Эфир: {onlineCount}</span>
              </div>
            </div>

            <div className="top-right-group">
              {!zenMode && (
                <>
                  <button
                    className={`sound-btn ${micActive ? 'active' : ''}`}
                    onClick={handleToggleSoloMic}
                    title="Микрофон-визуализатор (без звука)"
                  >
                    {micActive ? <Mic size={15} /> : <MicOff size={15} />}
                  </button>
                  <button
                    className={`sound-btn ${gyroEnabled ? 'active' : ''}`}
                    onClick={handleToggleGyro}
                    title="Датчики устройства"
                  >
                    <Compass size={15} />
                  </button>
                  <button
                    className="sound-btn"
                    onClick={() => {
                      hapticImpact('light');
                      setZenMode(true);
                    }}
                    title="Режим Песочницы и цвета фрактала"
                  >
                    <Sliders size={15} />
                  </button>
                </>
              )}
              <button className="sound-btn" onClick={handleToggleSound} aria-label="Звук">
                {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </button>
            </div>
          </div>
        )}

        {!zenMode && layerIdx === 1 && (
          <div className="thought-bubble">{currentLayer.thoughts[thoughtIndex]}</div>
        )}

        {zenMode ? (
          <ZenDock
            geometryIdx={geometryIdx}
            onSelectGeometry={(idx) => {
              hapticImpact('light');
              setGeometryIdx(idx);
            }}
            palette={palette}
            onSelectPalette={handleSelectPalette}
            frequencyHz={frequencyHz}
            onSelectFrequency={handleSelectFrequency}
            entropy={entropy}
            onChangeEntropy={setEntropy}
            micActive={micActive}
            onToggleMic={handleToggleSoloMic}
            gyroEnabled={gyroEnabled}
            onToggleGyro={handleToggleGyro}
            hudHidden={hudHidden}
            onToggleHud={() => setHudHidden((h) => !h)}
            onExitZen={() => {
              hapticImpact('light');
              setZenMode(false);
            }}
          />
        ) : (
          <div className="bottom-card">
            <h1 className="philosophy-title">{currentLayer.title}</h1>
            <p className="philosophy-text">
              {layerIdx === 5 && syncCompleted
                ? 'Граница между «Я» и «Другими» растворилась. Все сознания в комнате звучат как единый аккорд.'
                : currentLayer.text}
            </p>

            {/* Быстрый выбор цвета своего фрактала на любом этапе */}
            <div className="zen-color-row" style={{ marginBottom: '12px' }}>
              {FRACTAL_PALETTES.map((p) => (
                <button
                  key={p.id}
                  className={`color-dot ${palette.id === p.id ? 'selected' : ''}`}
                  style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}
                  onClick={() => handleSelectPalette(p)}
                  title={`Цвет фрактала: ${p.name}`}
                />
              ))}
            </div>

            {layerIdx < 4 && (
              <>
                <div className="action-hint">
                  <span>{currentLayer.instruction}</span>
                  <span>{progressPercent}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                {layerIdx === 3 && (
                  <button className="primary-btn" onClick={handleSendWaveNow}>
                    <span className="btn-inner">
                      <Radio size={14} /> Послать световую волну всем онлайн ({onlineCount})
                    </span>
                  </button>
                )}
              </>
            )}

            {layerIdx === 4 && (
              <div>
                <div className="archetype-box">
                  <div className="archetype-tag">
                    {archetype.sigil} ТВОЙ АРХЕТИП • ИНДЕКС ТИШИНЫ {silenceScore}%
                  </div>
                  <div className="archetype-name">{archetype.title}</div>
                  <div className="archetype-desc">{archetype.description}</div>
                </div>

                <div className="btn-grid-2">
                  <button className="primary-btn sync-btn" onClick={() => handleCreateVoiceRoom('1v1')}>
                    <span className="btn-inner">
                      <Users size={14} /> Комната 1 на 1 (Голос)
                    </span>
                  </button>
                  <button className="primary-btn sync-btn" onClick={() => handleCreateVoiceRoom('group5')}>
                    <span className="btn-inner">
                      <Users size={14} /> Комната на 5 (Голос)
                    </span>
                  </button>
                </div>

                <div className="btn-grid-2">
                  <button
                    className="primary-btn"
                    onClick={() => {
                      hapticImpact('medium');
                      setArtifactOpen(true);
                    }}
                  >
                    <span className="btn-inner">
                      <ImageIcon size={14} /> Карточка Stories
                    </span>
                  </button>
                  <button
                    className="primary-btn"
                    onClick={() => {
                      hapticImpact('light');
                      setZenMode(true);
                    }}
                  >
                    <span className="btn-inner">
                      <Sliders size={14} /> Режим Zen
                    </span>
                  </button>
                </div>

                <div className="btn-grid-2" style={{ marginTop: '6px' }}>
                  <button className="primary-btn ghost-btn" onClick={addToHomeScreen}>
                    <span className="btn-inner">
                      <Smartphone size={13} /> На экран
                    </span>
                  </button>
                  <button className="primary-btn ghost-btn" onClick={handleRestart}>
                    <span className="btn-inner">
                      <RotateCcw size={13} /> Заново
                    </span>
                  </button>
                </div>
              </div>
            )}

            {layerIdx === 5 && (
              <div>
                <div className="action-hint">
                  <span>
                    {syncCompleted
                      ? 'Единство достигнуто'
                      : roomPeers.length > 0
                      ? `В комнате: ${roomPeers.length + 1} / ${roomMode === 'group5' ? 5 : 2} чел.`
                      : 'Ожидание участников по ссылке...'}
                  </span>
                  <span>{progressPercent}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>

                <div className="btn-grid-2">
                  <button className="primary-btn" onClick={handleToggleRoomMic}>
                    <span className="btn-inner">
                      {roomMicMuted ? <MicOff size={14} /> : <Mic size={14} />}
                      {roomMicMuted ? 'Вкл. голос' : 'Голос в эфире'}
                    </span>
                  </button>
                  <button
                    className="primary-btn"
                    onClick={() => {
                      const url = quantumNetwork.getInviteLink(BOT_USERNAME, APP_SHORT_NAME);
                      shareLinkToTelegram(
                        url,
                        'Присоединяйся в голосовую квантовую комнату AETHER!'
                      );
                    }}
                  >
                    <span className="btn-inner">
                      <Share2 size={14} /> Пригласить
                    </span>
                  </button>
                </div>

                <button className="primary-btn ghost-btn" onClick={handleRestart}>
                  <span className="btn-inner">
                    <Sparkles size={13} /> Выйти из комнаты
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <ArtifactModal
        isOpen={artifactOpen}
        onClose={() => setArtifactOpen(false)}
        canvasRef={canvasRef}
        archetype={archetype}
        silenceScore={silenceScore}
        frequencyHz={frequencyHz}
        palette={palette}
      />
    </div>
  );
}
