import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Share2, RotateCcw, Users, Sparkles, ArrowLeft, Eye, Sliders } from 'lucide-react';
import VoidCanvas from './components/VoidCanvas';
import MetaverseMenu from './components/MetaverseMenu';
import IdentityModal from './components/IdentityModal';
import ZenDock from './components/ZenDock';
import ArtifactModal from './components/ArtifactModal';
import GameShell from './components/games/GameShell';
import GlowHockey from './components/games/GlowHockey';
import EightBallPool from './components/games/EightBallPool';
import HaxBall from './components/games/HaxBall';
import CurveFever from './components/games/CurveFever';
import PongGame from './components/games/PongGame';
import RussianLotto from './components/games/RussianLotto';
import SeaBattle from './components/games/SeaBattle';
import DurakGame from './components/games/DurakGame';
import DominoGame from './components/games/DominoGame';
import YahtzeeGame from './components/games/YahtzeeGame';

import { LAYERS } from './data/philosophy';
import { GAMES_CATALOG } from './data/gamesCatalog';
import { computeArchetype } from './data/archetypes';
import { initTelegram, hapticImpact, hapticNotification, saveProgress, openTelegramShare } from './utils/telegram';
import { soundEngine } from './utils/soundEngine';
import { quantumSync } from './utils/quantumSync';
import { loadIdentity, saveIdentity } from './utils/identity';

const GAME_COMPONENTS = {
  hockey: GlowHockey,
  pool: EightBallPool,
  haxball: HaxBall,
  curve: CurveFever,
  pong: PongGame,
  lotto: RussianLotto,
  seabattle: SeaBattle,
  durak: DurakGame,
  domino: DominoGame,
  yahtzee: YahtzeeGame
};

export default function App() {
  const [screen, setScreen] = useState('menu'); // 'menu' | 'aether' | 'zen' | 'game'
  const [activeGame, setActiveGame] = useState(null);
  const [initialRoomId, setInitialRoomId] = useState(null);
  const [onlineStats, setOnlineStats] = useState({ total: 1 });
  const [identity, setIdentity] = useState(() => loadIdentity());
  const [showIdentityModal, setShowIdentityModal] = useState(false);

  // Zen & Visual state
  const [geometryId, setGeometryId] = useState('crystal');
  const [freqHz, setFreqHz] = useState(432);
  const [entropy, setEntropy] = useState(0.2);
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);

  // AETHER 6-Layer State
  const [layerIdx, setLayerIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [thoughtIndex, setThoughtIndex] = useState(0);
  const [silenceScore, setSilenceScore] = useState(100);
  const [showArtifact, setShowArtifact] = useState(false);
  const canvasElRef = useRef(null);

  // Layer 6 Quantum Sync
  const [partnerConnected, setPartnerConnected] = useState(false);
  const [partnerPos, setPartnerPos] = useState({ x: 0.6, y: 0, active: false });
  const [myPos, setMyPos] = useState({ x: -0.6, y: 0, active: false });
  const [syncCompleted, setSyncCompleted] = useState(false);

  const holdTimerRef = useRef(null);
  const myPosRef = useRef(myPos);
  const partnerPosRef = useRef(partnerPos);
  myPosRef.current = myPos;
  partnerPosRef.current = partnerPos;

  const currentLayer = LAYERS[layerIdx];

  useEffect(() => {
    initTelegram();
    const unsubLobby = quantumSync.subscribeLobby(setOnlineStats);

    const route = quantumSync.getIncomingRoute();
    if (route?.type === 'layer6') {
      setScreen('aether');
      setLayerIdx(5);
      quantumSync.connect(route.roomId, {
        onPartnerJoin: () => {
          setPartnerConnected(true);
          hapticNotification('success');
        },
        onPartnerMove: (pos) => setPartnerPos(pos)
      });
    } else if (route?.type === 'game') {
      const found = GAMES_CATALOG.find((g) => g.id === route.gameId);
      if (found) {
        setActiveGame(found);
        setInitialRoomId(route.roomId);
        setScreen('game');
      }
    }

    return () => {
      unsubLobby();
      quantumSync.disconnect();
    };
  }, []);

  // Layer 2: 8 seconds of stillness
  useEffect(() => {
    if (screen !== 'aether' || layerIdx !== 1) return;
    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev + 0.25 >= currentLayer.target) {
          clearInterval(timer);
          advanceLayer();
          return currentLayer.target;
        }
        return prev + 0.25;
      });
    }, 250);
    const thoughtTimer = setInterval(() => {
      setThoughtIndex((prev) => (prev + 1) % currentLayer.thoughts.length);
    }, 3000);
    return () => {
      clearInterval(timer);
      clearInterval(thoughtTimer);
    };
  }, [screen, layerIdx]);

  // Layer 4: Hold impulse
  useEffect(() => {
    if (screen !== 'aether' || layerIdx !== 3 || !isHolding) return;
    holdTimerRef.current = setInterval(() => {
      hapticImpact('light');
      setProgress((prev) => {
        if (prev + 8 >= currentLayer.target) {
          clearInterval(holdTimerRef.current);
          setIsHolding(false);
          advanceLayer();
          return 100;
        }
        return prev + 8;
      });
    }, 200);
    return () => clearInterval(holdTimerRef.current);
  }, [screen, layerIdx, isHolding]);

  // Layer 6: Continuous proximity loop via refs (zero reset on move)
  useEffect(() => {
    if (screen !== 'aether' || layerIdx !== 5 || syncCompleted) return;
    const interval = setInterval(() => {
      const mp = myPosRef.current;
      const pp = partnerPosRef.current;
      if (!mp.active || !pp.active) return;
      const dist = Math.hypot(mp.x - pp.x, mp.y - pp.y);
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
  }, [screen, layerIdx, syncCompleted]);

  const advanceLayer = () => {
    hapticNotification('success');
    soundEngine.pulse();
    setLayerIdx((prev) => {
      const next = Math.min(prev + 1, 4);
      soundEngine.setLayerFrequency(next);
      saveProgress(next, silenceScore);
      return next;
    });
    setProgress(0);
  };

  const handleTap = () => {
    if (screen !== 'aether') return;
    if (!soundOn) setSoundOn(soundEngine.toggle());

    if (layerIdx === 0) {
      hapticImpact('medium');
      soundEngine.pulse();
      setProgress((prev) => {
        if (prev + 1 >= currentLayer.target) {
          advanceLayer();
          return 0;
        }
        return prev + 1;
      });
    } else if (layerIdx === 1) {
      hapticImpact('rigid');
      setProgress(0);
      setSilenceScore((s) => Math.max(42, s - 7));
    } else if (layerIdx === 3) {
      setIsHolding(true);
    }
  };

  const handleSwipeDelta = (delta) => {
    if (screen !== 'aether' || layerIdx !== 2) return;
    setProgress((prev) => {
      const next = prev + delta;
      if (Math.floor(next / 25) > Math.floor(prev / 25)) hapticImpact('soft');
      if (next >= currentLayer.target) {
        advanceLayer();
        return 0;
      }
      return next;
    });
  };

  const handleInvitePartner = () => {
    hapticImpact('medium');
    const room = quantumSync.createRoom('sync');
    const inviteUrl = quantumSync.getInviteLink(room);
    setLayerIdx(5);
    setProgress(0);
    setSyncCompleted(false);
    soundEngine.setLayerFrequency(5);
    quantumSync.connect(room, {
      onPartnerJoin: () => {
        setPartnerConnected(true);
        hapticNotification('success');
      },
      onPartnerMove: (pos) => setPartnerPos(pos)
    });
    openTelegramShare(inviteUrl, 'Войди в резонанс со мной. Удерживай экран, чтобы объединить наши пространства в AETHER.');
  };

  const handleToggleSound = (e) => {
    e?.stopPropagation();
    setSoundOn(soundEngine.toggle());
    hapticImpact('light');
  };

  const handleToggleGyro = async () => {
    if (!gyroEnabled && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return;
      } catch (_) {}
    }
    setGyroEnabled((v) => !v);
  };

  const archetype = computeArchetype({ silenceScore, tapAvgMs: 360, swipeSmoothness: 0.72 });
  const progressPercent = Math.min(100, Math.round((progress / currentLayer.target) * 100));
  const ActiveGameComp = activeGame ? GAME_COMPONENTS[activeGame.id] : null;

  return (
    <div className="app-container" onPointerUp={() => isHolding && setIsHolding(false)}>
      <VoidCanvas
        layer={screen === 'aether' ? layerIdx : 4}
        progress={progress}
        isHolding={isHolding}
        partnerPos={partnerPos}
        paletteId={identity.paletteId}
        geometryId={screen === 'zen' ? geometryId : 'crystal'}
        entropy={screen === 'zen' ? entropy : 0.15}
        gyroEnabled={gyroEnabled}
        onTap={handleTap}
        onSwipeDelta={handleSwipeDelta}
        onSyncPointerMove={(pos) => {
          if (screen !== 'aether' || layerIdx !== 5) return;
          setMyPos(pos);
          quantumSync.sendState({ type: 'move', ...pos });
        }}
        onRendererReady={(el) => (canvasElRef.current = el)}
      />

      {screen === 'menu' && (
        <MetaverseMenu
          onlineStats={onlineStats}
          identity={identity}
          soundOn={soundOn}
          onToggleSound={handleToggleSound}
          onOpenIdentity={() => setShowIdentityModal(true)}
          onOpenZen={() => setScreen('zen')}
          onStartAether={() => {
            setLayerIdx(0);
            setProgress(0);
            setScreen('aether');
          }}
          onSelectGame={(game) => {
            setActiveGame(game);
            setInitialRoomId(null);
            setScreen('game');
          }}
        />
      )}

      {screen === 'zen' && (
        <div className="ui-layer">
          <div className="top-bar">
            {!hudHidden ? (
              <button className="secondary-btn" onClick={() => setScreen('menu')}>
                <ArrowLeft size={14} /> В Метавселенную
              </button>
            ) : (
              <button className="icon-btn" onClick={() => setHudHidden(false)}>
                <Eye size={15} />
              </button>
            )}
            {!hudHidden && (
              <button className="sound-btn" onClick={handleToggleSound}>
                {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </button>
            )}
          </div>

          {!hudHidden && (
            <ZenDock
              paletteId={identity.paletteId}
              geometryId={geometryId}
              freqHz={freqHz}
              entropy={entropy}
              gyroEnabled={gyroEnabled}
              onChangePalette={(paletteId) => {
                const next = { ...identity, paletteId };
                setIdentity(next);
                saveIdentity(next);
              }}
              onChangeGeometry={setGeometryId}
              onChangeFreq={(hz) => {
                setFreqHz(hz);
                soundEngine.setSolfeggio(hz);
              }}
              onChangeEntropy={setEntropy}
              onToggleGyro={handleToggleGyro}
              onHideHud={() => setHudHidden(true)}
              onClose={() => setScreen('menu')}
            />
          )}
        </div>
      )}

      {screen === 'aether' && (
        <div className="ui-layer">
          <div className="top-bar">
            <button className="secondary-btn" onClick={() => { quantumSync.disconnect(); setScreen('menu'); }}>
              <ArrowLeft size={14} /> Меню
            </button>
            <div className="layer-badge">{currentLayer.code}</div>
            <div className="top-actions">
              <button className="icon-btn" onClick={() => setScreen('zen')}>
                <Sliders size={14} />
              </button>
              <button className="sound-btn" onClick={handleToggleSound}>
                {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </button>
            </div>
          </div>

          {layerIdx === 1 && <div className="thought-bubble">{currentLayer.thoughts[thoughtIndex]}</div>}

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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="action-hint">
                  <span>Архетип: {archetype.sigil} {archetype.name}</span>
                  <span>Тишина: {silenceScore}%</span>
                </div>
                <button className="primary-btn" onClick={handleInvitePartner}>
                  <Users size={15} /> Открыть Слой VI: Синхронизация двоих
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="secondary-btn" style={{ flex: 1 }} onClick={() => setShowArtifact(true)}>
                    <Sparkles size={13} /> Карточка Stories
                  </button>
                  <button className="secondary-btn" style={{ flex: 1 }} onClick={() => { setLayerIdx(0); setProgress(0); setSilenceScore(100); }}>
                    <RotateCcw size={13} /> Заново
                  </button>
                </div>
              </div>
            )}

            {layerIdx === 5 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                    <Share2 size={15} /> Отправить ссылку ещё раз
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {screen === 'game' && activeGame && ActiveGameComp && (
        <GameShell
          game={activeGame}
          identity={identity}
          initialRoomId={initialRoomId}
          onExit={() => {
            setScreen('menu');
            setActiveGame(null);
            setInitialRoomId(null);
          }}
        >
          {(roomProps) => <ActiveGameComp {...roomProps} />}
        </GameShell>
      )}

      {showIdentityModal && (
        <IdentityModal
          identity={identity}
          onChange={(next) => {
            setIdentity(next);
            saveIdentity(next);
          }}
          onClose={() => setShowIdentityModal(false)}
        />
      )}

      {showArtifact && (
        <ArtifactModal
          canvasEl={canvasElRef.current}
          archetype={archetype}
          silenceScore={silenceScore}
          freqHz={freqHz}
          onClose={() => setShowArtifact(false)}
        />
      )}
    </div>
  );
}
