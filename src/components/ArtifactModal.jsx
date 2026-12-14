import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { BOT_USERNAME, APP_SHORT_NAME } from '../config.js';
import { shareLinkToTelegram, hapticImpact } from '../utils/telegram.js';

export default function ArtifactModal({
  isOpen,
  onClose,
  canvasRef,
  archetype,
  silenceScore,
  frequencyHz,
  palette
}) {
  const [cardUrl, setCardUrl] = useState(null);

  useEffect(() => {
    if (!isOpen || !canvasRef?.current) return;

    try {
      const sourceCanvas = canvasRef.current;
      const out = document.createElement('canvas');
      out.width = 1080;
      out.height = 1920;
      const ctx = out.getContext('2d');

      // 1. Космический фон
      ctx.fillStyle = '#040406';
      ctx.fillRect(0, 0, out.width, out.height);

      // 2. Вставка живого 3D-фрактала с сохранением пропорций
      const scale = Math.max(out.width / sourceCanvas.width, out.height / sourceCanvas.height);
      const drawW = sourceCanvas.width * scale;
      const drawH = sourceCanvas.height * scale;
      const offsetX = (out.width - drawW) / 2;
      const offsetY = (out.height - drawH) / 2 - 120;
      ctx.drawImage(sourceCanvas, offsetX, offsetY, drawW, drawH);

      // 3. Мягкое виньетирование снизу для читаемости типографики
      const grad = ctx.createLinearGradient(0, 820, 0, 1920);
      grad.addColorStop(0, 'rgba(4, 4, 6, 0)');
      grad.addColorStop(0.45, 'rgba(4, 4, 6, 0.82)');
      grad.addColorStop(1, 'rgba(4, 4, 6, 0.98)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 820, out.width, 1100);

      // 4. Рамка артефакта
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 48, out.width - 96, out.height - 96);

      // 5. Верхний бейдж
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.font = '500 26px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AETHER // КАРТА СОЗНАНИЯ', out.width / 2, 128);

      // 6. Сигил и Архетип
      ctx.fillStyle = palette.secondary;
      ctx.font = '400 84px serif';
      ctx.fillText(archetype.sigil, out.width / 2, 1220);

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 68px Georgia, serif';
      ctx.fillText(archetype.title, out.width / 2, 1320);

      ctx.fillStyle = palette.secondary;
      ctx.font = '400 30px Inter, sans-serif';
      ctx.fillText(archetype.subtitle.toUpperCase(), out.width / 2, 1380);

      // 7. Перенос описания архетипа по строкам
      ctx.fillStyle = 'rgba(244, 244, 246, 0.78)';
      ctx.font = '300 32px Inter, sans-serif';
      const words = archetype.description.split(' ');
      let line = '';
      let y = 1465;
      for (let i = 0; i < words.length; i++) {
        const test = line + words[i] + ' ';
        if (ctx.measureText(test).width > 860 && i > 0) {
          ctx.fillText(line.trim(), out.width / 2, y);
          line = words[i] + ' ';
          y += 46;
        } else {
          line = test;
        }
      }
      ctx.fillText(line.trim(), out.width / 2, y);

      // 8. Нижние метрики (Индекс Тишины + Частота)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(120, 1690);
      ctx.lineTo(960, 1690);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 42px Inter, sans-serif';
      ctx.fillText(`ИНДЕКС ТИШИНЫ: ${silenceScore}%   •   ${frequencyHz} ГЦ`, out.width / 2, 1765);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '400 24px Inter, sans-serif';
      const handle =
        BOT_USERNAME && BOT_USERNAME !== 'YOUR_BOT_USERNAME'
          ? `@${BOT_USERNAME}`
          : 'AETHER QUANTUM VOID';
      ctx.fillText(handle, out.width / 2, 1825);

      setCardUrl(out.toDataURL('image/png'));
    } catch (_) {}
  }, [isOpen, canvasRef, archetype, silenceScore, frequencyHz, palette]);

  if (!isOpen) return null;

  const handleDownload = () => {
    if (!cardUrl) return;
    hapticImpact('medium');
    const a = document.createElement('a');
    a.href = cardUrl;
    a.download = `aether-card-${silenceScore}.png`;
    a.click();
  };

  const handleShare = async () => {
    hapticImpact('medium');
    const botUrl =
      BOT_USERNAME && BOT_USERNAME !== 'YOUR_BOT_USERNAME'
        ? `https://t.me/${BOT_USERNAME}/${APP_SHORT_NAME}`
        : window.location.href;
    const text = `Мой архетип в AETHER: «${archetype.title}» (Индекс Тишины ${silenceScore}%, ${frequencyHz} Гц). Узнай свой:`;

    try {
      if (cardUrl && navigator.canShare) {
        const blob = await (await fetch(cardUrl)).blob();
        const file = new File([blob], 'aether-mind-card.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'AETHER', text });
          return;
        }
      }
    } catch (_) {}

    shareLinkToTelegram(botUrl, text);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="layer-badge">АРТЕФАКТ ДЛЯ STORIES</span>
          <button className="sound-btn" onClick={onClose} aria-label="Закрыть">
            <X size={16} />
          </button>
        </div>

        {cardUrl && (
          <div className="artifact-preview-wrap">
            <img src={cardUrl} alt="Карта сознания AETHER" className="artifact-preview-img" />
          </div>
        )}

        <div className="modal-actions">
          <button className="primary-btn sync-btn" onClick={handleShare}>
            <span className="btn-inner">
              <Share2 size={15} /> Поделиться в Stories / Чат
            </span>
          </button>
          <button className="primary-btn" onClick={handleDownload}>
            <span className="btn-inner">
              <Download size={15} /> Скачать PNG (1080×1920)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
