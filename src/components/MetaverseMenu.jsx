import React from 'react';
import { Play, Shield, Sparkles, Users, Zap } from 'lucide-react';
import { METAVERSE_WORLDS, ARENA_FORMATS } from '../data/philosophy.js';

export default function MetaverseMenu({
  stats,
  selectedWorldId,
  onSelectWorld,
  selectedFormat,
  onSelectFormat,
  anonIdentity,
  palette,
  onOpenIdentity,
  onLaunchWorld,
  portalDomRefs
}) {
  const activeWorld =
    METAVERSE_WORLDS.find((w) => w.id === selectedWorldId) || METAVERSE_WORLDS[0];
  const isArenaWorld = ['resonance', 'pulse_ball', 'constellation'].includes(activeWorld.id);

  return (
    <>
      {/* 3D-привязанные голографические метки порталов прямо в пространстве (обновляются на 60 FPS без React ре-рендеров) */}
      <div className="astral-portals-overlay">
        {METAVERSE_WORLDS.map((world) => {
          const count = stats.byWorld[world.id] || 0;
          const isSelected = world.id === activeWorld.id;
          return (
            <div
              key={world.id}
              ref={(el) => {
                if (portalDomRefs?.current) portalDomRefs.current[world.id] = el;
              }}
              className={`portal-node-badge ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectWorld(world.id)}
            >
              <div className="portal-node-title" style={{ color: world.color }}>
                {world.title}
              </div>
              <div className="portal-node-count">
                <span className="live-dot" style={{ background: world.color }} />
                {count} в потоке
              </div>
            </div>
          );
        })}
      </div>

      {/* Нижняя стеклянная консоль управления Астральной Метавселенной */}
      <div className="bottom-card metaverse-console">
        <div className="meta-top-strip">
          <button className="anon-pill" onClick={onOpenIdentity}>
            <span
              className="anon-dot"
              style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}
            />
            <Shield size={12} />
            <span>{anonIdentity.anonCode}</span>
            <span className="anon-edit-tag">Аноним</span>
          </button>

          <div className="format-counters">
            <span>1v1: {stats.byFormat['1v1'] || 0}</span>
            <span>2v2: {stats.byFormat['2v2'] || 0}</span>
            <span>Поток: {stats.byFormat.mass || 0}</span>
          </div>
        </div>

        {/* Горизонтальный выбор миров / игр */}
        <div className="zen-row" style={{ marginTop: '10px' }}>
          {METAVERSE_WORLDS.map((w) => {
            const count = stats.byWorld[w.id] || 0;
            return (
              <button
                key={w.id}
                className={`zen-pill ${w.id === activeWorld.id ? 'selected' : ''}`}
                onClick={() => onSelectWorld(w.id)}
              >
                {w.title} ({count})
              </button>
            );
          })}
        </div>

        <div className="world-detail-box">
          <div className="world-detail-head">
            <span className="archetype-tag" style={{ color: activeWorld.color }}>
              {activeWorld.code} • СЕЙЧАС В МИРЕ: {stats.byWorld[activeWorld.id] || 0}
            </span>
          </div>
          <div className="philosophy-title" style={{ fontSize: '23px', marginBottom: '4px' }}>
            {activeWorld.title}
          </div>
          <p className="philosophy-text" style={{ marginBottom: '10px', fontSize: '12.5px' }}>
            {activeWorld.rules}
          </p>

          {/* Селектор формата для совместных игр: 1 на 1, 2 на 2, Все вместе (без лимита) */}
          {isArenaWorld && (
            <div className="format-selector-grid">
              {ARENA_FORMATS.map((fmt) => (
                <button
                  key={fmt.id}
                  className={`format-card ${selectedFormat === fmt.id ? 'selected' : ''}`}
                  onClick={() => onSelectFormat(fmt.id)}
                >
                  <div className="format-title">
                    <Users size={12} /> {fmt.label}
                  </div>
                  <div className="format-sub">{fmt.desc}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="btn-grid-2">
          <button
            className="primary-btn sync-btn"
            onClick={() => onLaunchWorld(activeWorld.id, selectedFormat, false)}
          >
            <span className="btn-inner">
              <Zap size={14} /> {isArenaWorld ? `Войти (${selectedFormat === 'mass' ? 'Все вместе' : selectedFormat})` : 'Открыть мир'}
            </span>
          </button>

          {isArenaWorld ? (
            <button
              className="primary-btn"
              onClick={() => onLaunchWorld(activeWorld.id, selectedFormat, true)}
            >
              <span className="btn-inner">
                <Sparkles size={14} /> Приватная комната
              </span>
            </button>
          ) : (
            <button className="primary-btn" onClick={onOpenIdentity}>
              <span className="btn-inner">
                <Play size={14} /> Настроить облик
              </span>
            </button>
          )}
        </div>
      </div>
    </>
  );
}
