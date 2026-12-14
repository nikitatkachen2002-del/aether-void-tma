import React from 'react';
import { X, RefreshCw } from 'lucide-react';
import { FRACTAL_PALETTES } from '../data/philosophy';
import { SHAPES, generateCallsign } from '../utils/identity';

export default function IdentityModal({ identity, onChange, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="top-bar" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Анонимный Астральный Профиль</h3>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
        </div>

        <p className="philosophy-text">
          Твой Telegram-аккаунт полностью скрыт от других игроков. В сети виден только твой астральный позывной и спектр.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
          <div>
            <div style={{ fontSize: 10, color: 'var(--muted)' }}>Позывной в эфире</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{identity.callsign}</div>
          </div>
          <button
            className="secondary-btn"
            onClick={() => onChange({ ...identity, callsign: generateCallsign() })}
          >
            <RefreshCw size={13} /> Сменить
          </button>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>Форма ядра</div>
          <div className="pill-row">
            {SHAPES.map((s) => (
              <button
                key={s.id}
                className={`pill-btn ${identity.shapeId === s.id ? 'active' : ''}`}
                onClick={() => onChange({ ...identity, shapeId: s.id })}
              >
                {s.icon} {s.name}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>Спектр энергии</div>
          <div className="pill-row">
            {FRACTAL_PALETTES.map((p) => (
              <button
                key={p.id}
                className={`pill-btn ${identity.paletteId === p.id ? 'active' : ''}`}
                onClick={() => onChange({ ...identity, paletteId: p.id })}
                style={{ borderLeft: `4px solid ${p.secondary}` }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <button className="primary-btn" onClick={onClose}>Сохранить образ</button>
      </div>
    </div>
  );
}
