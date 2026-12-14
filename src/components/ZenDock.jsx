import React from 'react';
import { Compass, Eye, EyeOff, Home, Mic, MicOff } from 'lucide-react';
import { GEOMETRIES, FRACTAL_PALETTES, SOLFEGGIO_FREQS } from '../data/philosophy.js';

export default function ZenDock({
  geometryIdx,
  onSelectGeometry,
  palette,
  onSelectPalette,
  frequencyHz,
  onSelectFrequency,
  entropy,
  onChangeEntropy,
  micActive,
  onToggleMic,
  gyroEnabled,
  onToggleGyro,
  hudHidden,
  onToggleHud,
  onExitToMenu
}) {
  if (hudHidden) {
    return (
      <button
        className="sound-btn hud-restore-btn"
        onClick={onToggleHud}
        aria-label="Показать панель"
      >
        <Eye size={16} />
      </button>
    );
  }

  return (
    <div className="bottom-card zen-dock">
      <div className="zen-header">
        <span className="zen-title">АРХИТЕКТОР ПУСТОТЫ // ZEN</span>
        <div className="zen-quick-icons">
          <button
            className={`chip-icon-btn ${micActive ? 'active' : ''}`}
            onClick={onToggleMic}
            title="Микрофон-визуализатор (без звука)"
          >
            {micActive ? <Mic size={14} /> : <MicOff size={14} />}
          </button>
          <button
            className={`chip-icon-btn ${gyroEnabled ? 'active' : ''}`}
            onClick={onToggleGyro}
            title="Датчики устройства"
          >
            <Compass size={14} />
          </button>
          <button className="chip-icon-btn" onClick={onToggleHud} title="Скрыть интерфейс">
            <EyeOff size={14} />
          </button>
        </div>
      </div>

      <div className="zen-row">
        {GEOMETRIES.map((g) => (
          <button
            key={g.id}
            className={`zen-pill ${geometryIdx === g.id ? 'selected' : ''}`}
            onClick={() => onSelectGeometry(g.id)}
          >
            {g.name}
          </button>
        ))}
      </div>

      <div className="zen-color-row">
        {FRACTAL_PALETTES.map((p) => (
          <button
            key={p.id}
            className={`color-dot ${palette.id === p.id ? 'selected' : ''}`}
            style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}
            onClick={() => onSelectPalette(p)}
          />
        ))}
      </div>

      <div className="zen-row">
        {SOLFEGGIO_FREQS.map((f) => (
          <button
            key={f.hz}
            className={`zen-pill ${frequencyHz === f.hz ? 'selected' : ''}`}
            onClick={() => onSelectFrequency(f.hz)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="zen-slider-row">
        <span>Энтропия</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.02"
          value={entropy}
          onChange={(e) => onChangeEntropy(parseFloat(e.target.value))}
          className="zen-slider"
        />
        <span>{Math.round(entropy * 100)}%</span>
      </div>

      <button className="primary-btn ghost-btn" onClick={onExitToMenu}>
        <span className="btn-inner">
          <Home size={13} /> В главное меню Метавселенной
        </span>
      </button>
    </div>
  );
}
