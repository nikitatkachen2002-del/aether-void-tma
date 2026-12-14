import React from 'react';
import { EyeOff, Compass, X } from 'lucide-react';
import { FRACTAL_PALETTES, GEOMETRIES, SOLFEGGIO_FREQS } from '../data/philosophy';

export default function ZenDock({
  paletteId,
  geometryId,
  freqHz,
  entropy,
  gyroEnabled,
  onChangePalette,
  onChangeGeometry,
  onChangeFreq,
  onChangeEntropy,
  onToggleGyro,
  onHideHud,
  onClose
}) {
  return (
    <div className="bottom-card interactive" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="top-bar">
        <span style={{ fontSize: 13, fontWeight: 700 }}>ZEN ПЕСОЧНИЦА // АРХИТЕКТОР</span>
        <div className="top-actions">
          <button className={`icon-btn ${gyroEnabled ? 'active' : ''}`} onClick={onToggleGyro} title="Гироскоп">
            <Compass size={15} />
          </button>
          <button className="icon-btn" onClick={onHideHud} title="Скрыть интерфейс">
            <EyeOff size={15} />
          </button>
          <button className="icon-btn" onClick={onClose} title="Закрыть">
            <X size={15} />
          </button>
        </div>
      </div>

      <div>
        <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 4 }}>Сакральная геометрия</div>
        <div className="pill-row">
          {GEOMETRIES.map((g) => (
            <button
              key={g.id}
              className={`pill-btn ${geometryId === g.id ? 'active' : ''}`}
              onClick={() => onChangeGeometry(g.id)}
            >
              {g.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 4 }}>Спектр фрактала</div>
        <div className="pill-row">
          {FRACTAL_PALETTES.map((p) => (
            <button
              key={p.id}
              className={`pill-btn ${paletteId === p.id ? 'active' : ''}`}
              onClick={() => onChangePalette(p.id)}
              style={{ borderLeft: `3px solid ${p.secondary}` }}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 4 }}>Частота Сольфеджио</div>
        <div className="pill-row">
          {SOLFEGGIO_FREQS.map((f) => (
            <button
              key={f.hz}
              className={`pill-btn ${freqHz === f.hz ? 'active' : ''}`}
              onClick={() => onChangeFreq(f.hz)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="action-hint">
          <span>Энтропия поля</span>
          <span>{Math.round(entropy * 100)}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={entropy}
          onChange={(e) => onChangeEntropy(parseFloat(e.target.value))}
          style={{ width: '100%' }}
        />
      </div>
    </div>
  );
}
