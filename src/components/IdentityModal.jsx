import React from 'react';
import { RefreshCw, Shield, X } from 'lucide-react';
import { CORE_SHAPES, AURA_STYLES } from '../utils/identity.js';
import { FRACTAL_PALETTES } from '../data/philosophy.js';

export default function IdentityModal({
  isOpen,
  onClose,
  anonIdentity,
  onUpdateIdentity,
  onRegenerateCode,
  palette,
  onSelectPalette
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="layer-badge">АНОНИМНАЯ ПРОЕКЦИЯ</span>
          <button className="sound-btn" onClick={onClose} aria-label="Закрыть">
            <X size={16} />
          </button>
        </div>

        <p className="philosophy-text" style={{ fontSize: '12px', marginBottom: '12px' }}>
          Твоё имя и аккаунт Telegram полностью скрыты. Другие игроки видят только твой астральный позывной, форму ядра и цвет энергии.
        </p>

        <div className="archetype-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="archetype-tag">
              <Shield size={11} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
              ТВОЙ ПОЗЫВНОЙ В ЭФИРЕ
            </div>
            <div className="archetype-name" style={{ fontSize: '20px', marginBottom: 0 }}>
              {anonIdentity.anonCode}
            </div>
          </div>
          <button className="chip-icon-btn" onClick={onRegenerateCode} title="Новый случайный код">
            <RefreshCw size={14} />
          </button>
        </div>

        <div className="archetype-tag" style={{ marginTop: '10px' }}>ФОРМА ЯДРА</div>
        <div className="zen-row">
          {CORE_SHAPES.map((sh) => (
            <button
              key={sh.id}
              className={`zen-pill ${anonIdentity.shapeId === sh.id ? 'selected' : ''}`}
              onClick={() => onUpdateIdentity({ ...anonIdentity, shapeId: sh.id })}
            >
              {sh.glyph} {sh.name}
            </button>
          ))}
        </div>

        <div className="archetype-tag" style={{ marginTop: '6px' }}>ТИП АУРЫ</div>
        <div className="zen-row">
          {AURA_STYLES.map((au) => (
            <button
              key={au.id}
              className={`zen-pill ${anonIdentity.auraId === au.id ? 'selected' : ''}`}
              onClick={() => onUpdateIdentity({ ...anonIdentity, auraId: au.id })}
            >
              {au.glyph} {au.name}
            </button>
          ))}
        </div>

        <div className="archetype-tag" style={{ marginTop: '6px' }}>СПЕКТР ЭНЕРГИИ</div>
        <div className="zen-color-row" style={{ marginTop: '6px' }}>
          {FRACTAL_PALETTES.map((p) => (
            <button
              key={p.id}
              className={`color-dot ${palette.id === p.id ? 'selected' : ''}`}
              style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}
              onClick={() => {
                onSelectPalette(p);
                onUpdateIdentity({ ...anonIdentity, paletteId: p.id });
              }}
            />
          ))}
        </div>

        <button className="primary-btn sync-btn" onClick={onClose}>
          Сохранить астральный облик
        </button>
      </div>
    </div>
  );
}
