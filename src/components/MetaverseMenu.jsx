import React, { useState } from 'react';
import { Sparkles, Users, Gamepad2, Dices, Sliders, Volume2, VolumeX, UserCheck } from 'lucide-react';
import { GAMES_CATALOG } from '../data/gamesCatalog';
import { getPaletteById } from '../utils/identity';

export default function MetaverseMenu({
  onlineStats,
  identity,
  soundOn,
  onToggleSound,
  onOpenIdentity,
  onOpenZen,
  onStartAether,
  onSelectGame
}) {
  const [tab, setTab] = useState('arcade');
  const pal = getPaletteById(identity.paletteId);

  const filteredGames = GAMES_CATALOG.filter((g) => g.category === tab);
  const featuredPortals = GAMES_CATALOG.slice(0, 4);

  return (
    <div className="metaverse-overlay">
      {/* Top Astral Telemetry Bar */}
      <div className="top-bar interactive">
        <div className="layer-badge">
          <span className="pulse-dot" />
          <span>ЭФИР: {onlineStats.total || 1} В ПОЛЕ</span>
        </div>

        <div className="top-actions">
          <button
            className="layer-badge"
            onClick={onOpenIdentity}
            style={{ borderColor: pal.secondary, cursor: 'pointer' }}
            title="Анонимный профиль"
          >
            <UserCheck size={13} color={pal.secondary} />
            <span>{identity.callsign}</span>
          </button>
          <button className="icon-btn" onClick={onOpenZen} title="Zen Песочница">
            <Sliders size={15} />
          </button>
          <button className="sound-btn" onClick={onToggleSound} title="Звук">
            {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
        </div>
      </div>

      {/* Holographic Floating Portals over 3D Singularity */}
      <div style={{ position: 'relative', flex: 1, pointerEvents: 'none' }}>
        {featuredPortals.map((g, idx) => {
          const coords = [
            { left: '22%', top: '28%' },
            { left: '78%', top: '28%' },
            { left: '22%', top: '68%' },
            { left: '78%', top: '68%' }
          ][idx];
          const count = onlineStats[`game_${g.id}`] || 0;
          return (
            <button
              key={g.id}
              className="portal-node"
              style={{ left: coords.left, top: coords.top, borderColor: `${g.color}66` }}
              onClick={() => onSelectGame(g)}
            >
              <span className="portal-title">{g.icon} {g.shortName}</span>
              <span className="portal-online">
                <span className="pulse-dot" style={{ width: 5, height: 5 }} />
                {count} в игре
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom Projection Console */}
      <div className="menu-console interactive">
        <div className="tab-row">
          <button
            className={`tab-btn ${tab === 'arcade' ? 'active' : ''}`}
            onClick={() => setTab('arcade')}
          >
            <Gamepad2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Аркады (5)
          </button>
          <button
            className={`tab-btn ${tab === 'tabletop' ? 'active' : ''}`}
            onClick={() => setTab('tabletop')}
          >
            <Dices size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Настольные (5)
          </button>
          <button
            className={`tab-btn ${tab === 'aether' ? 'active' : ''}`}
            onClick={() => setTab('aether')}
          >
            <Sparkles size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Путь AETHER
          </button>
        </div>

        {tab !== 'aether' ? (
          <div className="games-grid">
            {filteredGames.map((game) => {
              const cnt = onlineStats[`game_${game.id}`] || 0;
              return (
                <button
                  key={game.id}
                  className="game-card"
                  onClick={() => onSelectGame(game)}
                >
                  <div className="game-card-top">
                    <span>{game.icon}</span>
                    <span className="portal-online">
                      <Users size={10} /> {cnt}
                    </span>
                  </div>
                  <div className="game-card-name">{game.name}</div>
                  <div className="game-card-meta">{game.desc}</div>
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p className="philosophy-text" style={{ margin: 0 }}>
              Пройди 6 экзистенциальных слоёв: от расщепления материи до квантовой синхронизации двоих по ссылке.
            </p>
            <button className="primary-btn" onClick={onStartAether}>
              <Sparkles size={15} /> Войти в Слой I // Материя
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
