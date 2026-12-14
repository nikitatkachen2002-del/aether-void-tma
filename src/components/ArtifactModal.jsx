import React, { useEffect, useState } from 'react';
import { X, Download, Share2 } from 'lucide-react';
import { shareCanvasToStory } from '../utils/telegram';

export default function ArtifactModal({ canvasEl, archetype, silenceScore, freqHz, onClose }) {
  const [imgUrl, setImgUrl] = useState('');

  useEffect(() => {
    const out = document.createElement('canvas');
    out.width = 720;
    out.height = 1280;
    const ctx = out.getContext('2d');

    ctx.fillStyle = '#040406';
    ctx.fillRect(0, 0, out.width, out.height);

    if (canvasEl) {
      try {
        ctx.drawImage(canvasEl, 0, 140, 720, 720);
      } catch (_) {}
    }

    const grad = ctx.createLinearGradient(0, 720, 0, 1280);
    grad.addColorStop(0, 'rgba(4,4,6,0)');
    grad.addColorStop(0.4, 'rgba(4,4,6,0.92)');
    grad.addColorStop(1, '#040406');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 720, 720, 560);

    ctx.fillStyle = '#a5b4fc';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('AETHER // АРХЕТИП НАБЛЮДАТЕЛЯ', 56, 860);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText(`${archetype.sigil} ${archetype.name}`, 56, 930);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '24px sans-serif';
    ctx.fillText(`Индекс Тишины: ${silenceScore}%   •   Частота: ${freqHz} Гц`, 56, 995);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '22px sans-serif';
    const words = archetype.desc.split(' ');
    let line = '';
    let y = 1065;
    for (const w of words) {
      if ((line + w).length > 44) {
        ctx.fillText(line, 56, y);
        line = w + ' ';
        y += 32;
      } else {
        line += w + ' ';
      }
    }
    if (line) ctx.fillText(line, 56, y);

    setImgUrl(out.toDataURL('image/png'));
  }, [canvasEl, archetype, silenceScore, freqHz]);

  const handleDownload = () => {
    if (!imgUrl) return;
    const a = document.createElement('a');
    a.href = imgUrl;
    a.download = `aether-${archetype.id}.png`;
    a.click();
  };

  const handleStory = () => {
    if (!imgUrl) return;
    const ok = shareCanvasToStory(imgUrl, `Мой архетип в AETHER: ${archetype.name} (${silenceScore}%)`);
    if (!ok) handleDownload();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="top-bar" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Карточка Архетипа</h3>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
        </div>

        {imgUrl && (
          <img
            src={imgUrl}
            alt="AETHER Artifact"
            style={{ width: '100%', borderRadius: 14, border: '1px solid var(--glass-border)', marginBottom: 12 }}
          />
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="primary-btn" onClick={handleStory}>
            <Share2 size={15} /> В Stories
          </button>
          <button className="secondary-btn" onClick={handleDownload}>
            <Download size={15} /> PNG
          </button>
        </div>
      </div>
    </div>
  );
}
