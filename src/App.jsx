import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Volume2,
  VolumeX,
  Share2,
  RotateCcw,
  Mic,
  MicOff,
  Compass,
  Sliders,
  Radio,
  Image as ImageIcon,
  Smartphone,
  Home,
  Shield
} from 'lucide-react';
import VoidCanvas from './components/VoidCanvas.jsx';
import MetaverseMenu from './components/MetaverseMenu.jsx';
import IdentityModal from './components/IdentityModal.jsx';
import ZenDock from './components/ZenDock.jsx';
import ArtifactModal from './components/ArtifactModal.jsx';
import { LAYERS, FRACTAL_PALETTES, METAVERSE_WORLDS } from './data/philosophy.js';
import { calculateArchetype } from './data/archetypes.js';
import {
  getOrCreateAnonIdentity,
  saveAnonIdentity,
  regenerateAnonCode
} from './utils/identity.js';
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
  // Режимы навигации: 'menu' (Астральная Метавселенная) | 'arena' (Игры 1v1, 2v2, Все вместе) | 'journey' (5 слоёв) | 'zen'
  const [screenMode, setScreenMode] = useState('menu');
  const [selectedWorldId, setSelectedWorldId] = useState('resonance');
  const [selectedFormat, setSelectedFormat] = useState('mass'); // '1v1' | '2v2' | 'mass'
  const [arenaPlayersCount, setArenaPlayersCount] = useState(1);
  const [arenaScore, setArenaScore] = useState(0);
  const [arenaVoiceOn, setArenaVoiceOn] = useState(false);

  // Анонимная астральная идентичность
  const [anonIdentity, setAnonIdentity] = useState(() => getOrCreateAnonIdentity());
  const [identityModalOpen, setIdentityModalOpen] = useState(false);

  // Состояние 5 слоёв философии
  const [layerIdx, setLayerIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [thoughtIndex, setThoughtIndex] = useState(0);
  const [silenceScore, setSilenceScore] = useState(100);

  // Zen-студия, датчики, микрофон-визуализатор
  const [hudHidden, setHudHidden] = useState(false);
  const [geometryIdx, setGeometryIdx] = useState(0);
  const [palette, setPalette] = useState(() => {
    const iden = getOrCreateAnonIdentity();
    return FRACTAL_PALETTES.find((p) => p.id === iden.paletteId) || FRACTAL_PALETTES[0];
  });
  const [frequencyHz, setFrequencyHz] = useState(432);
  const [entropy, setEntropy] = useState(0.22);
  const [micActive, setMicActive] = useState(false);
  const [gyroEnabled, setGyroEnabled] = useState(false);

  // Живая статистика всей метавселенной (люди онлайн по мирам и форматам)
  const [metaverseStats, setMetaverseStats] = useState({
    total: 1,
    byWorld: { menu: 1, resonance: 0, pulse_ball: 0, constellation: 0, journey: 0, zen: 0 },
    byFormat: { '1v1': 0, '2v2': 0, mass: 0 }
  });
  const [globalWaveTrigger, setGlobalWaveTrigger] = useState(0);
  const [artifactOpen, setArtifactOpen] = useState(false);

  // Ссылки для 60 FPS проекции без ре-рендера React
  const portalDomRefs = useRef({});
  const canvasRef = useRef(null);
  const tapIntervalsRef = useRef([]);
  const lastTapTimeRef = useRef(0);
  const swipeSmoothnessRef = useRef(50);
  const holdTimerRef = useRef(null);
  const silenceScoreRef = useRef(100);

  const currentLayer = LAYERS[layerIdx];
  const activeWorldMeta =
    METAVERSE_WORLDS.find((w) => w.id === selectedWorldId) || METAVERSE_WORLDS[0];

  useEffect(() => {
    silenceScoreRef.current = silenceScore;
  }, [silenceScore]);

  // Инициализация метавселенной и проверка входящей ссылки-приглашения
  useEffect(() => {
    initTelegram();

    loadProgress((saved) => {
      if (saved?.frequencyHz) setFrequencyHz(saved.frequencyHz);
    });

    quantumNetwork.initMetaverse({
      onStatsUpdate: (stats) => setMetaverseStats(stats),
      onGlobalWave: () => {
        setGlobalWaveTrigger((n) => n + 1);
        hapticImpact('soft');
        soundEngine.pulse(528);
      }
    });

    const incoming = quantumNetwork.getIncomingInvite();
    if (incoming) {
      enterArenaWorld(incoming.game, incoming.format, incoming.roomId);
    } else {
      quantumNetwork.setActivityContext('menu', 'none');
    }

    return () => {
      micAnalyzer.stop();
      soundEngine.stop();
      quantumNetwork.disconnectAll();
    };
  }, []);

  // Логика СЛОЯ 2 (Путь 5 слоёв): Наблюдение 8 секунд тишины
  useEffect(() => {
    if (screenMode !== 'journey' || layerIdx !== 1) return;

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
  }, [screenMode, layerIdx]);

  // Логика СЛОЯ 4: Удержание центра и волна в общий эфир
  useEffect(() => {
    if (screenMode !== 'journey' || layerIdx !== 3 || !isHolding) return;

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
  }, [screenMode, layerIdx, isHolding, palette]);

  const archetype = useMemo(
    () =>
      calculateArchetype({
        silenceScore,
        tapIntervals: tapIntervalsRef.current,
        swipeSmoothness: swipeSmoothnessRef.current
      }),
    [silenceScore, layerIdx]
  );

  // Запуск любого мира из Главного Меню Метавселенной
  const enterArenaWorld = async (gameId, format = 'mass', customRoomId = null, isPrivate = false) => {
    hapticImpact('medium');
    setSelectedWorldId(gameId);
    setSelectedFormat(format);
    setArenaScore(0);
    setArenaVoiceOn(false);
    setScreenMode('arena');

    const match = customRoomId
      ? { roomId: customRoomId, game: gameId, format }
      : quantumNetwork.findOrCreateArena(gameId, format, isPrivate);

    await quantumNetwork.joinArena({
      roomId: match.roomId,
      game: match.game,
      format: match.format,
      identity: anonIdentity,
      onPeerCountChange: (count) => setArenaPlayersCount(count)
    });
  };

  const handleLaunchWorld = (worldId, format, isPrivate = false) => {
    hapticImpact('medium');
    setSelectedWorldId(worldId);

    if (worldId === 'journey') {
      quantumNetwork.leaveArena();
      quantumNetwork.setActivityContext('journey', 'none');
      setScreenMode('journey');
      setLayerIdx(0);
      setProgress(0);
    } else if (worldId === 'zen') {
      quantumNetwork.leaveArena();
      quantumNetwork.setActivityContext('zen', 'none');
      setScreenMode('zen');
    } else {
      enterArenaWorld(worldId, format, null, isPrivate);
    }
  };

  const handleReturnToMenu = () => {
    hapticImpact('light');
    quantumNetwork.leaveArena();
    quantumNetwork.setActivityContext('menu', 'none');
    setArenaVoiceOn(false);
    setHudHidden(false);
    setScreenMode('menu');
  };

  const advanceLayer = () => {
    hapticNotification('success');
    soundEngine.pulse();
    setLayerIdx((prev) => {
      const next = Math.min(prev + 1, 4);
      soundEngine.setLayerFrequency(next);
      saveProgress({ layerId: next, silenceScore: silenceScoreRef.current, frequencyHz });
      return next;
    });
    setProgress(0);
  };

  const handleTap = () => {
    if (!soundOn && screenMode !== 'arena') {
      const started = soundEngine.toggle();
      setSoundOn(started);
    }

    if (screenMode === 'arena') {
      hapticImpact('light');
      soundEngine.pulse(528);
      return;
    }

    if (screenMode !== 'journey') return;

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
    if (screenMode !== 'journey' || layerIdx !== 2) return;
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
  };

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

  const handleToggleArenaVoice = async () => {
    hapticImpact('medium');
    micAnalyzer.stop();
    setMicActive(false);
    const active = await quantumNetwork.toggleArenaVoice();
    setArenaVoiceOn(active);
  };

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

  const handleSelectPalette = (newPal) => {
    hapticImpact('light');
    setPalette(newPal);
    const updatedIden = { ...anonIdentity, paletteId: newPal.id };
    setAnonIdentity(updatedIden);
    saveAnonIdentity(updatedIden);
  };

  const handleSelectFrequency = (hz) => {
    hapticImpact('light');
    setFrequencyHz(hz);
    soundEngine.setSolfeggioFrequency(hz);
    if (!soundOn) {
      const started = soundEngine.toggle();
      setSoundOn(started);
    }
    saveProgress({ layerId: layerIdx, silenceScore, frequencyHz: hz });
  };

  const handleSendWaveNow = () => {
    hapticImpact('medium');
    soundEngine.pulse(528);
    quantumNetwork.sendGlobalWave(palette.primary);
    setGlobalWaveTrigger((n) => n + 1);
  };

  const progressPercent = Math.min(100, Math.round((progress / currentLayer.target) * 100));

  return (
    <div className="app-container" onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}>
      <VoidCanvas
        screenMode={screenMode}
        activeGame={selectedWorldId}
        arenaFormat={selectedFormat}
        layer={layerIdx}
        progress={progress}
        isHolding={isHolding}
        geometryIdx={geometryIdx}
        palette={palette}
        anonIdentity={anonIdentity}
        entropy={entropy}
        gyroEnabled={gyroEnabled}
        globalWaveTrigger={globalWaveTrigger}
        onSelectWorldFrom3D={(worldId) => {
          hapticImpact('light');
          setSelectedWorldId(worldId);
        }}
        onTap={handleTap}
        onSwipeDelta={handleSwipeDelta}
        onScoreChange={setArenaScore}
        portalDomRefs={portalDomRefs}
        canvasRefOut={canvasRef}
      />

      <div className="ui-layer">
        {!hudHidden && (
          <div className="top-bar">
            <div className="top-left-group">
              {screenMode !== 'menu' && (
                <button className="sound-btn" onClick={handleReturnToMenu} title="В главное меню">
                  <Home size={15} />
                </button>
              )}
              <div className="layer-badge">
                {screenMode === 'menu'
                  ? 'AETHER // МЕТАВСЕЛЕННАЯ'
                  : screenMode === 'arena'
                  ? `${activeWorldMeta.title} • ${selectedFormat === 'mass' ? 'ВСЕ ВМЕСТЕ' : selectedFormat}`
                  : screenMode === 'zen'
                  ? 'ZEN // СТУДИЯ'
                  : currentLayer.code}
              </div>
              <div
                className="live-pill"
                onClick={handleSendWaveNow}
                style={{ pointerEvents: 'auto', cursor: 'pointer' }}
              >
                <span className="live-dot" />
                <span>
                  {screenMode === 'arena'
                    ? `В арене: ${arenaPlayersCount}`
                    : `В эфире: ${metaverseStats.total}`}
                </span>
              </div>
            </div>

            <div className="top-right-group">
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
                  const state = soundEngine.toggle();
                  setSoundOn(state);
                }}
                aria-label="Звук"
              >
                {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </button>
            </div>
          </div>
        )}

        {/* ЭКРАН 1: ГЛАВНОЕ МЕНЮ — АСТРАЛЬНО-ЭНЕРГЕТИЧЕСКАЯ ПРОЕКЦИОННАЯ МЕТАВСЕЛЕННАЯ */}
        {screenMode === 'menu' && (
          <MetaverseMenu
            stats={metaverseStats}
            selectedWorldId={selectedWorldId}
            onSelectWorld={(id) => {
              hapticImpact('light');
              setSelectedWorldId(id);
            }}
            selectedFormat={selectedFormat}
            onSelectFormat={(fmt) => {
              hapticImpact('light');
              setSelectedFormat(fmt);
            }}
            anonIdentity={anonIdentity}
            palette={palette}
            onOpenIdentity={() => {
              hapticImpact('light');
              setIdentityModalOpen(true);
            }}
            onLaunchWorld={handleLaunchWorld}
            portalDomRefs={portalDomRefs}
          />
        )}

        {/* ЭКРАН 2: СОВМЕСТНАЯ ИГРА В АРЕНЕ (1v1, 2v2, ВСЕ ВМЕСТЕ — 0 ЛАГОВ) */}
        {screenMode === 'arena' && (
          <div className="arena-hud-bar">
            <div className="arena-score-block">
              <span className="archetype-tag" style={{ marginBottom: 0 }}>
                <Shield size={10} style={{ verticalAlign: 'middle', marginRight: '3px' }} />
                {anonIdentity.anonCode}
              </span>
              <span className="arena-score-val">{arenaScore} ЭНЕРГИИ</span>
            </div>

            <div className="arena-actions-inline">
              <button
                className={`chip-icon-btn ${arenaVoiceOn ? 'active' : ''}`}
                onClick={handleToggleArenaVoice}
                title="Голосовой чат арены"
              >
                {arenaVoiceOn ? <Mic size={14} /> : <MicOff size={14} />}
              </button>
              <button
                className="chip-icon-btn"
                onClick={() => {
                  hapticImpact('light');
                  setIdentityModalOpen(true);
                }}
                title="Сменить цвет/облик"
              >
                <Sliders size={14} />
              </button>
              <button
                className="chip-icon-btn"
                onClick={() => {
                  const url = quantumNetwork.getInviteLink(BOT_USERNAME, APP_SHORT_NAME);
                  shareLinkToTelegram(
                    url,
                    `Заходи в астральную арену «${activeWorldMeta.title}» (${selectedFormat === 'mass' ? 'Все вместе' : selectedFormat}) в AETHER!`
                  );
                }}
                title="Пригласить в эту арену"
              >
                <Share2 size={14} />
              </button>
            </div>
          </div>
        )}

        {/* ЭКРАН 3: ПУТЬ 5 СЛОЁВ СОЗНАНИЯ */}
        {screenMode === 'journey' && layerIdx === 1 && (
          <div className="thought-bubble">{currentLayer.thoughts[thoughtIndex]}</div>
        )}

        {screenMode === 'journey' && (
          <div className="bottom-card">
            <h1 className="philosophy-title">{currentLayer.title}</h1>
            <p className="philosophy-text">{currentLayer.text}</p>

            <div className="zen-color-row" style={{ marginBottom: '10px' }}>
              {FRACTAL_PALETTES.map((p) => (
                <button
                  key={p.id}
                  className={`color-dot ${palette.id === p.id ? 'selected' : ''}`}
                  style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}
                  onClick={() => handleSelectPalette(p)}
                />
              ))}
            </div>

            {layerIdx < 4 ? (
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
                      <Radio size={14} /> Послать волну всем в метавселенной ({metaverseStats.total})
                    </span>
                  </button>
                )}
              </>
            ) : (
              <div>
                <div className="archetype-box">
                  <div className="archetype-tag">
                    {archetype.sigil} ТВОЙ АРХЕТИП • ИНДЕКС ТИШИНЫ {silenceScore}%
                  </div>
                  <div className="archetype-name">{archetype.title}</div>
                  <div className="archetype-desc">{archetype.description}</div>
                </div>

                <div className="btn-grid-2">
                  <button
                    className="primary-btn sync-btn"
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
                    onClick={() => handleLaunchWorld('resonance', 'mass')}
                  >
                    <span className="btn-inner">
                      <Radio size={14} /> В общую арену
                    </span>
                  </button>
                </div>

                <div className="btn-grid-2" style={{ marginTop: '6px' }}>
                  <button className="primary-btn ghost-btn" onClick={addToHomeScreen}>
                    <span className="btn-inner">
                      <Smartphone size={13} /> На экран
                    </span>
                  </button>
                  <button
                    className="primary-btn ghost-btn"
                    onClick={() => {
                      setLayerIdx(0);
                      setProgress(0);
                      setSilenceScore(100);
                    }}
                  >
                    <span className="btn-inner">
                      <RotateCcw size={13} /> Заново
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ЭКРАН 4: ZEN СТУДИЯ */}
        {screenMode === 'zen' && (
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
            onExitToMenu={handleReturnToMenu}
          />
        )}
      </div>

      <IdentityModal
        isOpen={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
        anonIdentity={anonIdentity}
        onUpdateIdentity={(updated) => {
          setAnonIdentity(updated);
          saveAnonIdentity(updated);
        }}
        onRegenerateCode={() => {
          hapticImpact('medium');
          setAnonIdentity((cur) => regenerateAnonCode(cur));
        }}
        palette={palette}
        onSelectPalette={handleSelectPalette}
      />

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
